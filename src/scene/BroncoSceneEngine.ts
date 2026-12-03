import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BRONCO_PAINTS,
  type BiomeTarget,
  type CameraPresetId,
  type SceneSnapshot,
} from '../types/scene';
import { createAtmosphericEffects, type AtmosphericEffectsSystem } from './atmosphere';
import { OverlandAudioEngine } from './audio';
import { createBiomePropsSystem, type BiomePropsSystem } from './biomeProps';
import { createBroncoModel, type BroncoModelHandle } from './broncoModel';
import { createSceneParticles, type SceneParticlesSystem } from './particles';
import {
  createMorphTerrain,
  createSkyDome,
  getTerrainHeight,
  getTrailCenterX,
  getTrailSlopeX,
  type MorphTerrainSystem,
  type SkyDomeSystem,
} from './terrain';
import { createProceduralTextures, type ProceduralTexturePack } from './textures';

interface CameraPresetTransform {
  offset: THREE.Vector3;
  lookAtOffset: THREE.Vector3;
}

const PRESET_TRANSFORMS: Record<CameraPresetId, CameraPresetTransform> = {
  hero: {
    offset: new THREE.Vector3(6.2, 2.55, -5.8),
    lookAtOffset: new THREE.Vector3(0, 1.15, -0.15),
  },
  chase: {
    offset: new THREE.Vector3(0.4, 2.85, 7.6),
    lookAtOffset: new THREE.Vector3(0, 1.35, -3.5),
  },
  profile: {
    offset: new THREE.Vector3(8.6, 1.95, 0.35),
    lookAtOffset: new THREE.Vector3(0, 1.15, 0),
  },
  aerial: {
    offset: new THREE.Vector3(14.5, 13.8, 12.2),
    lookAtOffset: new THREE.Vector3(0, 0.4, -1.5),
  },
};

// Pre-allocated scratch colors & vectors for zero GC inside render loop
const _desertSunColor = new THREE.Color(0xffe1b5);
const _forestSunColor = new THREE.Color(0xe6f2dc);
const _desertSkyHemi = new THREE.Color(0x88c2eb);
const _forestSkyHemi = new THREE.Color(0x88b0aa);
const _desertGroundHemi = new THREE.Color(0xc48248);
const _forestGroundHemi = new THREE.Color(0x2c422c);
const _desertFogColor = new THREE.Color(0xe2bf98);
const _forestFogColor = new THREE.Color(0x9fb5ad);
const _desertRimColor = new THREE.Color(0xffcfa0);
const _forestRimColor = new THREE.Color(0xbce0d2);

const _sunDir = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();
const _rearLeftPos = new THREE.Vector3();
const _rearRightPos = new THREE.Vector3();
const _prevBroncoPos = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class BroncoSceneEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;

  private textures: ProceduralTexturePack;
  private terrain: MorphTerrainSystem;
  private skyDome: SkyDomeSystem;
  private bronco: BroncoModelHandle;
  private biomeProps: BiomePropsSystem;
  private particles: SceneParticlesSystem;
  private atmosphere: AtmosphericEffectsSystem;
  private audio: OverlandAudioEngine;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private fog: THREE.FogExp2;
  private envRT: THREE.WebGLRenderTarget;

  private onSnapshot: (snap: SceneSnapshot) => void;
  private snapshotThrottleTimer = 0;

  // Simulation state
  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private elapsed = 0;
  private travelZ = 0;
  private currentSpeed = 6.2;

  // Biome transfer state
  private biomeProgress = 0; // 0 = Desert, 1 = Forest
  private targetBiome: BiomeTarget = 'desert';
  private isTransferring = false;
  private waveDirection = 1; // +1 Desert->Forest, -1 Forest->Desert
  private waveRadius = -10;
  private waveIntensity = 0;

  // Interactive toggles
  private isCruising = true;
  private lightsOn = true;
  private weatherEnabled = true;
  private weatherMix = 1.0;
  private paintId = BRONCO_PAINTS[0].id;
  private cameraPreset: CameraPresetId = 'hero';
  private audioEnabled = false;
  private cameraTransitionActive = false;

  // Bound event listeners for clean teardown
  private handleResizeBound: () => void;
  private handleContextLostBound: (e: Event) => void;
  private handleContextRestoredBound: () => void;

  constructor(container: HTMLElement, onSnapshot: (snap: SceneSnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.isSoftwareGl = detectSoftwareGl();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    // 1. Renderer configured to Studio PBR standards
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // 2. Scene, Fog & Mandatory Studio RoomEnvironment Reflection Map
    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(_desertFogColor.getHex(), 0.0115);
    this.scene.fog = this.fog;
    this.scene.background = _desertFogColor.clone();

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // 3. Perspective Camera & Damped OrbitControls
    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.15, 280);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 34;
    this.controls.maxPolarAngle = Math.PI * 0.468;
    this.controls.minPolarAngle = 0.14;

    this.controls.addEventListener('start', () => {
      // Cancel scripted camera transition immediately so user always owns the camera
      this.cameraTransitionActive = false;
    });

    // 4. Three-Point + Outdoor Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(_desertSkyHemi, _desertGroundHemi, 0.85);
    this.hemiLight.position.set(0, 40, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(_desertSunColor, 2.35);
    this.sunLight.position.set(22, 24, -18);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const d = 17;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 75;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(_desertRimColor, 0.72);
    this.rimLight.position.set(-18, 12, 20);
    this.scene.add(this.rimLight);

    // 5. Procedural Textures & Scene Subsystems
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.skyDome = createSkyDome();
    this.scene.add(this.skyDome.mesh);

    this.terrain = createMorphTerrain(this.textures);
    this.scene.add(this.terrain.mesh);

    this.bronco = createBroncoModel(this.textures, BRONCO_PAINTS[0], this.isSoftwareGl);
    this.bronco.setLights(this.lightsOn, 0);
    this.scene.add(this.bronco.root);

    this.biomeProps = createBiomePropsSystem();
    this.scene.add(this.biomeProps.group);

    this.particles = createSceneParticles(this.textures);
    this.scene.add(this.particles.group);

    this.atmosphere = createAtmosphericEffects(this.textures);
    this.scene.add(this.atmosphere.group);

    this.audio = new OverlandAudioEngine();

    // Initialize Bronco position on trail & hero camera framing
    this.positionBroncoOnTrail(0.016, 0);
    _prevBroncoPos.copy(this.bronco.root.position);
    const heroCfg = PRESET_TRANSFORMS.hero;
    this.camera.position.copy(this.bronco.root.position).add(heroCfg.offset);
    this.controls.target.copy(this.bronco.root.position).add(heroCfg.lookAtOffset);
    this.controls.update();

    // Update props once immediately so Frame 1 is fully populated
    this.biomeProps.update(
      this.travelZ,
      this.bronco.root.position.x,
      this.biomeProgress,
      this.waveRadius,
      this.waveDirection,
      0,
    );

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind resize & context recovery listeners
    this.handleResizeBound = this.handleResize.bind(this);
    this.handleContextLostBound = (e: Event) => {
      e.preventDefault();
      this.stopLoop();
    };
    this.handleContextRestoredBound = () => {
      if (!this.disposed) {
        this.lastTimestamp = performance.now();
        this.startLoop();
      }
    };

    window.addEventListener('resize', this.handleResizeBound);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLostBound);
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.handleContextRestoredBound,
    );

    this.emitSnapshot();
    this.lastTimestamp = performance.now();
    this.startLoop();
  }

  public triggerTransfer(explicitTarget?: BiomeTarget): void {
    const nextTarget: BiomeTarget =
      explicitTarget ?? (this.biomeProgress < 0.5 ? 'forest' : 'desert');
    this.targetBiome = nextTarget;
    this.waveDirection = nextTarget === 'forest' ? 1 : -1;
    this.isTransferring = true;
    this.audio.triggerTransferSweep(nextTarget === 'forest');
    this.emitSnapshot();
  }

  public setBiomeProgress(progress: number): void {
    const clamped = THREE.MathUtils.clamp(progress, 0, 1);
    // Keep wave direction consistent with scrubbing direction
    if (Math.abs(clamped - this.biomeProgress) > 0.0005) {
      this.waveDirection = clamped >= this.biomeProgress ? 1 : -1;
    }
    this.isTransferring = false;
    this.biomeProgress = clamped;
    this.targetBiome = clamped >= 0.5 ? 'forest' : 'desert';
    this.emitSnapshot();
  }

  public setPaint(paintId: string): void {
    const found = BRONCO_PAINTS.find((p) => p.id === paintId);
    if (!found) return;
    this.paintId = found.id;
    this.bronco.setPaint(found);
    this.emitSnapshot();
  }

  public setCameraPreset(preset: CameraPresetId): void {
    this.cameraPreset = preset;
    this.cameraTransitionActive = true;
    this.emitSnapshot();
  }

  public setCruising(cruising: boolean): void {
    this.isCruising = cruising;
    this.emitSnapshot();
  }

  public setLights(on: boolean): void {
    this.lightsOn = on;
    this.bronco.setLights(on, this.biomeProgress);
    this.emitSnapshot();
  }

  public setWeather(enabled: boolean): void {
    this.weatherEnabled = enabled;
    this.emitSnapshot();
  }

  public setAudio(on: boolean): void {
    this.audioEnabled = on;
    this.audio.setEnabled(on);
    this.emitSnapshot();
  }

  private emitSnapshot(): void {
    this.onSnapshot({
      biomeProgress: this.biomeProgress,
      isTransferring: this.isTransferring,
      targetBiome: this.targetBiome,
      isCruising: this.isCruising,
      lightsOn: this.lightsOn,
      weatherEnabled: this.weatherEnabled,
      paintId: this.paintId,
      cameraPreset: this.cameraPreset,
      audioEnabled: this.audioEnabled,
    });
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private positionBroncoOnTrail(dt: number, waveBump: number): void {
    const wz = -this.travelZ;
    const trailX = getTrailCenterX(wz);
    const slopeX = getTrailSlopeX(wz); // dX / dZ

    // Sample terrain height at center, front, rear, left, right for authentic 4-wheel grounding
    const hCenter = getTerrainHeight(trailX, 0, this.travelZ, this.biomeProgress);
    const hFront = getTerrainHeight(trailX, -1.5, this.travelZ, this.biomeProgress);
    const hRear = getTerrainHeight(trailX, 1.5, this.travelZ, this.biomeProgress);
    const hLeft = getTerrainHeight(trailX - 1.0, 0, this.travelZ, this.biomeProgress);
    const hRight = getTerrainHeight(trailX + 1.0, 0, this.travelZ, this.biomeProgress);

    this.bronco.root.position.set(trailX, hCenter, 0);

    // Bronco drives toward -Z, so yaw aligns with tangent (-slopeX, -1)
    const yaw = Math.atan2(slopeX, 1);
    this.bronco.root.rotation.y = yaw;

    // Terrain pitch & roll angles
    const roadPitch = Math.atan2(hFront - hRear, 3.0);
    const roadRoll = Math.atan2(hLeft - hRight, 2.0);

    // Subtle front wheel counter-steer following upcoming trail curvature
    const aheadSlope = getTrailSlopeX(wz - 4.5);
    const steerAngle = THREE.MathUtils.clamp((aheadSlope - slopeX) * 2.2, -0.32, 0.32);

    this.bronco.updateKinematics(
      dt,
      this.currentSpeed,
      steerAngle,
      roadRoll,
      roadPitch,
      waveBump,
    );
  }

  private updateAtmosphere(sunGlareFactor: number, canopyDappleLight: number): void {
    const b = this.biomeProgress;

    // Desert sun sits dramatically above the far horizon for harsh glare & rim drama;
    // Forest sun shifts higher/angled to slice diagonally through pine canopy in god-rays
    _sunDir.set(
      THREE.MathUtils.lerp(-22, -16, b),
      THREE.MathUtils.lerp(13.5, 22, b),
      THREE.MathUtils.lerp(24, 18, b),
    );
    this.sunLight.position.copy(this.bronco.root.position).add(_sunDir);
    this.sunLight.target.position.copy(this.bronco.root.position);
    this.sunLight.color.copy(_desertSunColor).lerp(_forestSunColor, b);
    const baseSunIntensity = THREE.MathUtils.lerp(2.65, 2.1, b);
    this.sunLight.intensity = baseSunIntensity * canopyDappleLight;

    this.hemiLight.color.copy(_desertSkyHemi).lerp(_forestSkyHemi, b);
    this.hemiLight.groundColor.copy(_desertGroundHemi).lerp(_forestGroundHemi, b);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.95, 0.98, b);

    this.rimLight.color.copy(_desertRimColor).lerp(_forestRimColor, b);
    this.rimLight.intensity = THREE.MathUtils.lerp(0.92, 0.68, b);

    // Horizon-matched FogExp2 — deepens into lush volumetric woodland mist in forest
    this.fog.color.copy(_desertFogColor).lerp(_forestFogColor, b);
    const baseFog = THREE.MathUtils.lerp(0.0112, 0.014, b);
    const weatherFogBoost = THREE.MathUtils.lerp(0.0022, 0.0062, b) * this.weatherMix;
    this.fog.density = baseFog + weatherFogBoost;
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.fog.color);
    }

    // Subtle exposure lift during harsh desert sun glare for bright sunlit feel
    this.renderer.toneMappingExposure = 1.06 + sunGlareFactor * 0.16;

    // Update sky dome & headlights
    this.skyDome.update(b, _sunDir, this.weatherMix);
    this.bronco.setLights(this.lightsOn, b);
  }

  private step(dt: number): void {
    this.elapsed += dt;

    // 1. Advance biome transfer if active (smooth cinematic 3.4s radial wave sweep)
    if (this.isTransferring) {
      const targetVal = this.targetBiome === 'forest' ? 1 : 0;
      const rate = 0.30; // ~3.3 seconds for full landscape wave sweep
      const dir = targetVal > this.biomeProgress ? 1 : -1;
      this.biomeProgress = THREE.MathUtils.clamp(
        this.biomeProgress + dir * rate * dt,
        0,
        1,
      );

      if (Math.abs(this.biomeProgress - targetVal) < 0.001) {
        this.biomeProgress = targetVal;
        this.isTransferring = false;
        this.emitSnapshot();
      } else {
        this.snapshotThrottleTimer += dt;
        if (this.snapshotThrottleTimer > 0.06) {
          this.snapshotThrottleTimer = 0;
          this.emitSnapshot();
        }
      }
    }

    // Map biomeProgress -> radial wave distance (0..78m outward from Bronco)
    // When going Desert->Forest (dir +1), wave expands 0 -> 78 as biomeProgress goes 0 -> 1.
    // When going Forest->Desert (dir -1), wave expands 0 -> 78 as biomeProgress goes 1 -> 0.
    const normalizedSweep =
      this.waveDirection >= 0 ? this.biomeProgress : 1 - this.biomeProgress;
    this.waveRadius = THREE.MathUtils.lerp(-4, 78, normalizedSweep);

    // Bell-shaped wave intensity peaks mid-transfer and vanishes cleanly at endpoints
    const endpointBell = Math.sin(this.biomeProgress * Math.PI);
    const targetWaveIntensity = endpointBell * (this.isTransferring ? 1.0 : 0.72);
    this.waveIntensity = THREE.MathUtils.damp(this.waveIntensity, targetWaveIntensity, 8, dt);

    // Subtle seismic heave as the wave first launches outward past the Bronco
    const waveBump =
      this.waveRadius > -2 && this.waveRadius < 12
        ? Math.exp(-Math.pow((this.waveRadius - 2.5) / 3.8, 2)) * this.waveIntensity
        : 0;

    // 2. Smooth cruise/park velocity
    const targetSpeed = this.isCruising ? 6.4 : 0;
    this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, targetSpeed, 3.6, dt);
    this.travelZ += this.currentSpeed * dt;

    // 3. Position Bronco & track lateral delta so camera follows smoothly along curving trail
    _prevBroncoPos.copy(this.bronco.root.position);
    this.positionBroncoOnTrail(dt, waveBump);

    const dx = this.bronco.root.position.x - _prevBroncoPos.x;
    const dy = this.bronco.root.position.y - _prevBroncoPos.y;
    // Keep user orbit relative to Bronco as it winds smoothly along the trail
    this.camera.position.x += dx;
    this.camera.position.y += dy;
    this.controls.target.x += dx;
    this.controls.target.y += dy;

    // 4. Smoothly damp scripted camera preset transitions
    if (this.cameraTransitionActive) {
      const cfg = PRESET_TRANSFORMS[this.cameraPreset];
      _targetCamPos.copy(this.bronco.root.position).add(cfg.offset);
      _targetLookAt.copy(this.bronco.root.position).add(cfg.lookAtOffset);

      const dampFactor = 4.6;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _targetCamPos.x, dampFactor, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _targetCamPos.y, dampFactor, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _targetCamPos.z, dampFactor, dt);

      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _targetLookAt.x, dampFactor, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _targetLookAt.y, dampFactor, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _targetLookAt.z, dampFactor, dt);

      if (
        this.camera.position.distanceToSquared(_targetCamPos) < 0.006 &&
        this.controls.target.distanceToSquared(_targetLookAt) < 0.006
      ) {
        this.cameraTransitionActive = false;
      }
    }

    this.controls.update();

    // 5. Update GPU terrain uniforms, atmospheric weather, lighting, biome props, particles & audio
    this.weatherMix = THREE.MathUtils.damp(
      this.weatherMix,
      this.weatherEnabled ? 1.0 : 0.0,
      4.5,
      dt,
    );

    const broncoX = this.bronco.root.position.x;
    this.terrain.uniforms.uTravelZ.value = this.travelZ;
    this.terrain.uniforms.uBroncoX.value = broncoX;
    this.terrain.uniforms.uBiomeProgress.value = this.biomeProgress;
    this.terrain.uniforms.uWaveRadius.value = this.waveRadius;
    this.terrain.uniforms.uWaveDirection.value = this.waveDirection;
    this.terrain.uniforms.uWaveIntensity.value = this.waveIntensity;
    this.terrain.uniforms.uWeatherIntensity.value = this.weatherMix;
    this.terrain.uniforms.uTime.value = this.elapsed;

    // Compute live sun vector before updating sun glare & god-rays
    _sunDir.set(
      THREE.MathUtils.lerp(-22, -16, this.biomeProgress),
      THREE.MathUtils.lerp(13.5, 22, this.biomeProgress),
      THREE.MathUtils.lerp(24, 18, this.biomeProgress),
    );

    const { sunGlareFactor, canopyDappleLight } = this.atmosphere.update(
      dt,
      this.elapsed,
      this.travelZ,
      this.currentSpeed,
      broncoX,
      this.bronco.root.position.y,
      this.biomeProgress,
      this.waveRadius,
      this.waveDirection,
      _sunDir,
      this.camera,
      this.weatherEnabled,
    );

    this.updateAtmosphere(sunGlareFactor, canopyDappleLight);

    this.biomeProps.update(
      this.travelZ,
      broncoX,
      this.biomeProgress,
      this.waveRadius,
      this.waveDirection,
      this.elapsed,
    );

    this.bronco.getRearWheelWorldPositions(_rearLeftPos, _rearRightPos);
    this.particles.update(
      dt,
      this.elapsed,
      this.currentSpeed,
      broncoX,
      this.biomeProgress,
      this.waveRadius,
      this.waveDirection,
      this.waveIntensity,
      _rearLeftPos,
      _rearRightPos,
      this.bronco.root.position.y,
    );

    this.audio.update(this.biomeProgress, this.isCruising);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      // Clamp dt to keep physics/damping rock-solid across tab switches or software WebGL pauses
      const dt = Math.min(Math.max(rawDt, 0.001), 0.1);

      this.step(dt);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = requestAnimationFrame(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private stopLoop(): void {
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  }

  public dispose(): void {
    this.disposed = true;
    this.stopLoop();

    window.removeEventListener('resize', this.handleResizeBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLostBound);
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.handleContextRestoredBound,
    );

    this.controls.dispose();
    this.terrain.dispose();
    this.skyDome.dispose();
    this.bronco.dispose();
    this.biomeProps.dispose();
    this.particles.dispose();
    this.atmosphere.dispose();
    this.textures.dispose();
    this.audio.dispose();
    this.envRT.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
