import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  BRONCO_PAINTS,
  GOAT_MODE_MAP,
  type BiomeTarget,
  type CameraPresetId,
  type PhotoAspect,
  type DriveMode,
  type GoatModeId,
  type SceneSnapshot,
} from '../types/scene';
import { detectPadOrTouchDevice } from '../utils/deviceInput';
import { createAtmosphericEffects, type AtmosphericEffectsSystem } from './atmosphere';
import { OverlandAudioEngine } from './audio';
import { createBiomePropsSystem, type BiomePropsSystem } from './biomeProps';
import { createBroncoModel, type BroncoModelHandle } from './broncoModel';
import { createCampModeSystem, type CampModeSystem } from './campMode';
import { createSceneParticles, type SceneParticlesSystem } from './particles';
import {
  createMorphTerrain,
  createSkyDome,
  getLocalBiomeFactor,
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

const PRESET_TRANSFORMS: Record<Exclude<CameraPresetId, 'cockpit' | 'wheel'>, CameraPresetTransform> = {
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

// Local-space camera mounts for Cockpit POV (inside bodyGroup) and Wheel Cam (on bronco.root)
const COCKPIT_EYE_LOCAL = new THREE.Vector3(-0.41, 1.66, 0.24);
const COCKPIT_LOOK_LOCAL = new THREE.Vector3(-0.22, 1.44, -9.5);
const WHEEL_CAM_LOCAL = new THREE.Vector3(-2.12, 0.64, -0.22);
const WHEEL_LOOK_LOCAL = new THREE.Vector3(-0.82, 0.58, -1.42);

// Pre-allocated scratch colors & vectors for zero GC inside render loop
const _desertSunColor = new THREE.Color(0xffe1b5);
const _forestSunColor = new THREE.Color(0xe6f2dc);
const _sunsetSunColor = new THREE.Color(0xff8e47);
const _nightMoonColor = new THREE.Color(0x7096cc);

const _desertSkyHemi = new THREE.Color(0x88c2eb);
const _forestSkyHemi = new THREE.Color(0x88b0aa);
const _sunsetSkyHemi = new THREE.Color(0xc46b5c);
const _nightSkyHemi = new THREE.Color(0x1c2e4f);

const _desertGroundHemi = new THREE.Color(0xc48248);
const _forestGroundHemi = new THREE.Color(0x2c422c);
const _sunsetGroundHemi = new THREE.Color(0x5a3524);
const _nightGroundHemi = new THREE.Color(0x0d151e);

const _desertFogColor = new THREE.Color(0xe2bf98);
const _forestFogColor = new THREE.Color(0x9fb5ad);
const _sunsetDesertFog = new THREE.Color(0xc97450);
const _sunsetForestFog = new THREE.Color(0x7c5a5c);
const _nightDesertFog = new THREE.Color(0x0c1422);
const _nightForestFog = new THREE.Color(0x0a161c);
const _tmpSunsetFog = new THREE.Color();
const _tmpNightFog = new THREE.Color();

const _desertRimColor = new THREE.Color(0xffcfa0);
const _forestRimColor = new THREE.Color(0xbce0d2);
const _sunsetRimColor = new THREE.Color(0xff8a54);
const _nightRimColor = new THREE.Color(0x4b74a8);

const _sunDir = new THREE.Vector3();
const _moonLightDir = new THREE.Vector3(14, 24, -20);
const _keyLightDir = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();
const _rearLeftPos = new THREE.Vector3();
const _rearRightPos = new THREE.Vector3();
const _prevBroncoPos = new THREE.Vector3();
const _rotatedOffset = new THREE.Vector3();
const _rotatedLook = new THREE.Vector3();
const _cockpitUp = new THREE.Vector3(0, 1, 0);
const _yAxis = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);
const _timeFactors = {
  sunElevation: 0,
  sunAzimuthCos: 0,
  nightFactor: 0,
  sunsetFactor: 0,
};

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

/**
 * Builds a procedural Outdoor Overland IBL environment scene for PMREMGenerator.
 * Produces smooth cobalt-sky zenith -> luminous soft horizon -> warm earth ground bounce
 * with gentle directional sky specular accents (zero blocky studio ceiling panels).
 */
function buildOutdoorOverlandEnvScene(): { scene: THREE.Scene; dispose: () => void } {
  const envScene = new THREE.Scene();
  const domeGeo = new THREE.SphereGeometry(40, 32, 24);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position + vec3(1e-6));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir + vec3(1e-6));
        float y = d.y;

        // Smooth outdoor sky gradient: deep cerulean zenith -> crisp azure mid -> controlled warm horizon
        // (keeps flat horizontal hoods rich & sculptural at grazing Fresnel angles instead of chalky white)
        vec3 zenithCol = vec3(0.14, 0.32, 0.62);
        vec3 midSkyCol = vec3(0.32, 0.50, 0.70);
        vec3 horizonCol = vec3(0.68, 0.65, 0.58);

        // Warm sunlit desert-ochre / earth ground bounce below horizon for lower-door contrast
        vec3 groundHorizon = vec3(0.48, 0.36, 0.25);
        vec3 groundNadir = vec3(0.18, 0.14, 0.10);

        vec3 col;
        if (y >= 0.0) {
          col = mix(horizonCol, midSkyCol, smoothstep(0.0, 0.24, y));
          col = mix(col, zenithCol, smoothstep(0.20, 0.85, y));
        } else {
          float g = clamp(-y, 0.0, 1.0);
          col = mix(horizonCol * 0.78, groundHorizon, smoothstep(0.0, 0.14, g));
          col = mix(col, groundNadir, smoothstep(0.12, 0.78, g));
        }

        // Crisp, sculptural automotive horizon reflection ribbon (subtle dark-to-bright horizon break)
        float hBand = (y - 0.025) * 18.0;
        float horizonGlow = exp(-(hBand * hBand)) * 0.14;
        col += vec3(0.95, 0.86, 0.72) * horizonGlow;

        // Soft directional solar-side atmospheric scattering accent (high elevation, controlled intensity)
        vec3 sunAccentDir = normalize(vec3(0.45, 0.68, 0.58));
        float sunDot = max(dot(d, sunAccentDir), 1e-4);
        col += vec3(1.0, 0.88, 0.70) * (pow(sunDot, 12.0) * 0.38 + pow(sunDot, 52.0) * 0.50);

        // Soft opposite-sky cool fill accent for fender/pillar edge definition
        vec3 fillAccentDir = normalize(vec3(-0.68, 0.36, -0.64));
        float fillDot = max(dot(d, fillAccentDir), 1e-4);
        col += vec3(0.52, 0.72, 0.94) * pow(fillDot, 8.0) * 0.22;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  envScene.add(dome);

  return {
    scene: envScene,
    dispose: () => {
      domeGeo.dispose();
      domeMat.dispose();
    },
  };
}

export class BroncoSceneEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;
  private isTouchDevice: boolean;
  private shadersReady = false;

  private textures: ProceduralTexturePack;
  private terrain: MorphTerrainSystem;
  private skyDome: SkyDomeSystem;
  private bronco: BroncoModelHandle;
  private camp: CampModeSystem;
  private biomeProps: BiomePropsSystem;
  private particles: SceneParticlesSystem;
  private atmosphere: AtmosphericEffectsSystem;
  private audio: OverlandAudioEngine;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private fog: THREE.FogExp2;
  private envRT: THREE.WebGLRenderTarget;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;

  private onSnapshot: (snap: SceneSnapshot) => void;
  private snapshotThrottleTimer = 0;
  private dashUpdateTimer = 0;
  private dashDirty = false;
  private lastDashTravelZ = 0;
  private lastDashOffset = 0;
  private lastDashPitch = 0;
  private lastDashRoll = 0;
  private lastDashBiome = 0;
  private lastDashGoat = 'NORM';
  private lastDashSpeed = 23;
  private telemetryTimer = 0;
  private lastEmittedSpeed = -1;
  private lastEmittedPitch = 999;
  private lastEmittedRoll = 999;

  // Simulation state
  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private elapsed = 0;
  private travelZ = 0;
  private currentSpeed = 6.4;

  // Manual driving & off-trail kinematics state
  private driveMode: DriveMode = 'autopilot';
  private goatMode: GoatModeId = 'normal';
  private campMode = false;
  private manualOffsetX = 0;
  private broncoYaw = 0;
  private driftIntensity = 0;
  private speedKmh = 23;
  private pitchDeg = 0;
  private rollDeg = 0;

  // Held driving keys (zero-GC plain flags)
  private keys = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    shift: false,
  };

  // Virtual (touch joystick / pedal) driving input — zero-GC plain fields
  private virtualInput = { throttle: 0, steer: 0, drift: false };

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
  private userOrbitedPreset = false;
  private cockpitSnapPending = false;

  // Quick Wins state: 24h Day/Night, Open-Air, Custom License Plate & Photo Mode
  private timeOfDay = 14.5;
  private roofOff = false;
  private doorsOff = false;
  private licensePlate = 'BRN 066';
  private photoMode = false;
  private photoFrozen = false;
  private cameraFov = 44;

  // Bound event listeners for clean teardown
  private handleResizeBound: () => void;
  private handleVisibilityChangeBound: () => void;
  private handleContextLostBound: (e: Event) => void;
  private handleContextRestoredBound: () => void;
  private handleKeyDownBound: (e: KeyboardEvent) => void;
  private handleKeyUpBound: (e: KeyboardEvent) => void;
  private handleWindowBlurBound: () => void;

  constructor(container: HTMLElement, onSnapshot: (snap: SceneSnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.isSoftwareGl = detectSoftwareGl();
    this.isTouchDevice = detectPadOrTouchDevice();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const initialDpr = this.getTargetPixelRatio();

    // 1. Renderer configured to Studio PBR standards
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(initialDpr);
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // 2. Scene, Fog & Procedural Outdoor Overland PMREM Reflection Map
    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(_desertFogColor.getHex(), 0.0115);
    this.scene.fog = this.fog;
    this.scene.background = _desertFogColor.clone();

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const outdoorEnv = buildOutdoorOverlandEnvScene();
    this.envRT = pmremGenerator.fromScene(outdoorEnv.scene, 0.03);
    this.scene.environment = this.envRT.texture;
    outdoorEnv.dispose();
    pmremGenerator.dispose();

    // 3. Perspective Camera & Damped OrbitControls
    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.12, 280);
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
      this.userOrbitedPreset = true;
    });

    // 4. Three-Point + Outdoor Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(_desertSkyHemi, _desertGroundHemi, 0.85);
    this.hemiLight.position.set(0, 40, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(_desertSunColor, 2.25);
    this.sunLight.position.set(22, 24, -18);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1536, 1536);
    const d = 14;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 68;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(_desertRimColor, 0.68);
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

    this.camp = createCampModeSystem(this.textures);
    this.bronco.bodyGroup.add(this.camp.vehicleGroup);
    this.scene.add(this.camp.worldGroup);

    this.biomeProps = createBiomePropsSystem();
    this.scene.add(this.biomeProps.group);

    this.particles = createSceneParticles(this.textures);
    this.scene.add(this.particles.group);

    this.atmosphere = createAtmosphericEffects(this.textures);
    this.scene.add(this.atmosphere.group);

    this.audio = new OverlandAudioEngine();

    // Initialize Bronco position on trail & hero camera framing
    this.broncoYaw = Math.atan2(getTrailSlopeX(0), 1);
    this.positionBronco(0.016, 0, 0, 0, false, false, 0);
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

    // Pre-warm shaders non-blockingly & configure MSAA HDR post-processing Bloom on hardware WebGL
    if (!this.isSoftwareGl) {
      const composerTarget = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.HalfFloatType,
        samples: 4,
      });
      this.composer = new EffectComposer(this.renderer, composerTarget);
      this.composer.setPixelRatio(initialDpr);
      this.composer.setSize(width, height);
      const renderPass = new RenderPass(this.scene, this.camera);
      const bloomW = Math.max(1, Math.floor(width * initialDpr * 0.5));
      const bloomH = Math.max(1, Math.floor(height * initialDpr * 0.5));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(bloomW, bloomH),
        0.18,
        0.36,
        1.28,
      );
      this.outputPass = new OutputPass();
      this.composer.addPass(renderPass);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(this.outputPass);
      // EffectComposer.addPass() resizes passes to full viewport; enforce half-res (~75% less fill-rate)
      this.bloomPass.setSize(bloomW, bloomH);
    }

    // Bind resize, visibility, driving keyboard & context recovery listeners
    this.handleResizeBound = this.handleResize.bind(this);
    this.handleVisibilityChangeBound = () => {
      if (this.disposed) return;
      if (document.hidden) {
        this.clearDrivingKeys();
        this.audio.setPaused(true);
        this.stopLoop();
      } else {
        this.audio.setPaused(false);
        this.lastTimestamp = performance.now();
        this.startLoop();
      }
    };
    this.handleContextLostBound = (e: Event) => {
      e.preventDefault();
      this.stopLoop();
    };
    this.handleContextRestoredBound = () => {
      if (!this.disposed && !document.hidden) {
        this.lastTimestamp = performance.now();
        this.startLoop();
      }
    };
    this.handleKeyDownBound = this.handleKeyDown.bind(this);
    this.handleKeyUpBound = this.handleKeyUp.bind(this);
    this.handleWindowBlurBound = this.clearDrivingKeys.bind(this);

    window.addEventListener('resize', this.handleResizeBound);
    document.addEventListener('visibilitychange', this.handleVisibilityChangeBound);
    window.addEventListener('keydown', this.handleKeyDownBound);
    window.addEventListener('keyup', this.handleKeyUpBound);
    window.addEventListener('blur', this.handleWindowBlurBound);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLostBound);
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.handleContextRestoredBound,
    );

    this.emitSnapshot();
    this.lastTimestamp = performance.now();
    if (!this.isSoftwareGl) {
      void this.warmupAndStart();
    } else {
      this.shadersReady = true;
      this.startLoop();
    }
  }

  private getTargetPixelRatio(): number {
    if (this.isSoftwareGl) return 1;
    const rawDpr = window.devicePixelRatio || 1;
    return Math.min(rawDpr, this.isTouchDevice ? 1.5 : 2);
  }

  private async warmupAndStart(): Promise<void> {
    try {
      await this.renderer.compileAsync(this.scene, this.camera);
    } catch {
      // Fall back cleanly if parallel shader compile rejects on an unusual context
    }
    if (this.disposed) return;
    this.shadersReady = true;
    this.lastTimestamp = performance.now();
    this.startLoop();
  }

  private clearDrivingKeys(): void {
    this.keys.forward = false;
    this.keys.backward = false;
    this.keys.left = false;
    this.keys.right = false;
    this.keys.shift = false;
    this.virtualInput.throttle = 0;
    this.virtualInput.steer = 0;
    this.virtualInput.drift = false;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement
    ) {
      return;
    }

    const code = e.code;
    if (code === 'KeyW' || code === 'ArrowUp') {
      this.keys.forward = true;
      if (this.driveMode === 'manual' && code === 'ArrowUp') e.preventDefault();
    } else if (code === 'KeyS' || code === 'ArrowDown') {
      this.keys.backward = true;
      if (this.driveMode === 'manual' && code === 'ArrowDown') e.preventDefault();
    } else if (code === 'KeyA' || code === 'ArrowLeft') {
      this.keys.left = true;
      if (this.driveMode === 'manual' && code === 'ArrowLeft') e.preventDefault();
    } else if (code === 'KeyD' || code === 'ArrowRight') {
      this.keys.right = true;
      if (this.driveMode === 'manual' && code === 'ArrowRight') e.preventDefault();
    } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
      this.keys.shift = true;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    const code = e.code;
    if (code === 'KeyW' || code === 'ArrowUp') {
      this.keys.forward = false;
    } else if (code === 'KeyS' || code === 'ArrowDown') {
      this.keys.backward = false;
    } else if (code === 'KeyA' || code === 'ArrowLeft') {
      this.keys.left = false;
    } else if (code === 'KeyD' || code === 'ArrowRight') {
      this.keys.right = false;
    } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
      this.keys.shift = false;
    }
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
    const wasCockpit = this.cameraPreset === 'cockpit';
    this.cameraPreset = preset;
    this.userOrbitedPreset = false;

    if (preset === 'cockpit') {
      this.controls.enabled = false;
      this.cameraTransitionActive = false;
      this.cockpitSnapPending = true;
    } else {
      if (wasCockpit) {
        this.camera.up.set(0, 1, 0);
      }
      this.controls.enabled = true;
      this.controls.minDistance = preset === 'wheel' ? 1.4 : 4.2;
      this.cameraTransitionActive = true;
    }
    if (preset !== 'aerial' && preset !== 'wheel') {
      this.dashDirty = true;
    }
    this.emitSnapshot();
  }

  public setCruising(cruising: boolean): void {
    this.isCruising = cruising;
    if (cruising) {
      this.campMode = false;
    } else if (this.driveMode === 'manual') {
      this.driveMode = 'autopilot';
      this.clearDrivingKeys();
    }
    this.emitSnapshot();
  }

  public setDriveMode(mode: DriveMode): void {
    if (this.driveMode === mode) return;
    this.driveMode = mode;
    if (mode === 'manual') {
      this.campMode = false;
      this.isCruising = true;
    } else {
      this.clearDrivingKeys();
    }
    this.emitSnapshot();
  }

  /**
   * Analog driving input from the Pad / Tablet virtual joystick & pedals
   * (throttle: -1 reverse … +1 forward, steer: -1 right … +1 left).
   */
  public setVirtualDriveInput(throttle: number, steer: number, drift: boolean): void {
    this.virtualInput.throttle = THREE.MathUtils.clamp(throttle, -1, 1);
    this.virtualInput.steer = THREE.MathUtils.clamp(steer, -1, 1);
    this.virtualInput.drift = drift;
  }

  public setGoatMode(mode: GoatModeId): void {
    if (this.goatMode === mode) return;
    this.goatMode = mode;
    this.emitSnapshot();
  }

  public setCampMode(on: boolean): void {
    if (this.campMode === on) return;
    this.campMode = on;
    if (on) {
      this.isCruising = false;
      this.driveMode = 'autopilot';
      this.clearDrivingKeys();
      // Rooftop tent needs the hardtop roof mounted
      if (this.roofOff) {
        this.roofOff = false;
        this.bronco.setOpenAir(this.roofOff, this.doorsOff);
      }
    }
    this.emitSnapshot();
  }

  public triggerHorn(): void {
    this.audio.triggerHorn();
  }

  public setLights(on: boolean): void {
    this.lightsOn = on;
    const { nightFactor } = this.computeTimeFactors();
    this.bronco.setLights(on, this.biomeProgress, nightFactor, this.weatherMix);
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

  public setTimeOfDay(hour: number): void {
    const wrapped = ((hour % 24) + 24) % 24;
    this.timeOfDay = wrapped;
    this.emitSnapshot();
  }

  public setRoofOff(off: boolean): void {
    this.roofOff = off;
    if (off && this.campMode) {
      // Pack up rooftop camp rig cleanly before removing hardtop
      this.campMode = false;
    }
    this.bronco.setOpenAir(this.roofOff, this.doorsOff);
    this.emitSnapshot();
  }

  public setDoorsOff(off: boolean): void {
    this.doorsOff = off;
    this.bronco.setOpenAir(this.roofOff, this.doorsOff);
    this.emitSnapshot();
  }

  public setLicensePlate(text: string): void {
    const sanitized = text.toUpperCase().slice(0, 8);
    this.licensePlate = sanitized;
    this.textures.updateLicensePlate(sanitized);
    this.emitSnapshot();
  }

  public setPhotoMode(active: boolean): void {
    this.photoMode = active;
    if (active) {
      this.cameraFov = Math.round(THREE.MathUtils.clamp(this.camera.fov, 24, 72));
    } else {
      this.photoFrozen = false;
    }
    this.emitSnapshot();
  }

  public setPhotoFrozen(frozen: boolean): void {
    this.photoFrozen = this.photoMode ? frozen : false;
    this.emitSnapshot();
  }

  public setCameraFov(fov: number): void {
    const clamped = THREE.MathUtils.clamp(fov, 24, 72);
    this.cameraFov = clamped;
    this.camera.fov = clamped;
    this.camera.updateProjectionMatrix();
    this.emitSnapshot();
  }

  public captureScreenshot(aspect: PhotoAspect = 'full'): void {
    if (this.disposed) return;

    // Render a fresh frame synchronously before reading the WebGL drawing buffer
    this.renderFrame();

    const src = this.renderer.domElement;
    const srcW = src.width;
    const srcH = src.height;
    if (srcW <= 0 || srcH <= 0) return;

    let cropW = srcW;
    let cropH = srcH;
    let sx = 0;
    let sy = 0;

    if (aspect !== 'full') {
      const targetRatio = aspect === '21:9' ? 21 / 9 : 16 / 9;
      const currentRatio = srcW / srcH;
      if (currentRatio > targetRatio) {
        cropH = srcH;
        cropW = Math.round(srcH * targetRatio);
      } else {
        cropW = srcW;
        cropH = Math.round(srcW / targetRatio);
      }
      sx = Math.round((srcW - cropW) / 2);
      sy = Math.round((srcH - cropH) / 2);
    }

    const outCanvas = document.createElement('canvas');
    outCanvas.width = cropW;
    outCanvas.height = cropH;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(src, sx, sy, cropW, cropH, 0, 0, cropW, cropH);

    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const aspectSlug = aspect === 'full' ? 'full' : aspect.replace(':', 'x');
    const filename = `bronco-overland-${aspectSlug}-${stamp}.png`;

    const triggerDownload = (url: string, revoke: boolean) => {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (revoke) {
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
    };

    if (typeof outCanvas.toBlob === 'function') {
      outCanvas.toBlob((blob) => {
        if (!blob) return;
        triggerDownload(URL.createObjectURL(blob), true);
      }, 'image/png');
    } else {
      triggerDownload(outCanvas.toDataURL('image/png'), false);
    }
  }

  private emitSnapshot(): void {
    this.lastEmittedSpeed = this.speedKmh;
    this.lastEmittedPitch = this.pitchDeg;
    this.lastEmittedRoll = this.rollDeg;
    this.onSnapshot({
      biomeProgress: this.biomeProgress,
      isTransferring: this.isTransferring,
      targetBiome: this.targetBiome,
      isCruising: this.isCruising,
      driveMode: this.driveMode,
      goatMode: this.goatMode,
      campMode: this.campMode,
      lightsOn: this.lightsOn,
      weatherEnabled: this.weatherEnabled,
      paintId: this.paintId,
      cameraPreset: this.cameraPreset,
      audioEnabled: this.audioEnabled,
      timeOfDay: this.timeOfDay,
      roofOff: this.roofOff,
      doorsOff: this.doorsOff,
      licensePlate: this.licensePlate,
      photoMode: this.photoMode,
      photoFrozen: this.photoFrozen,
      cameraFov: this.cameraFov,
      speedKmh: this.speedKmh,
      pitchDeg: this.pitchDeg,
      rollDeg: this.rollDeg,
    });
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const dpr = this.getTargetPixelRatio();
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(
        Math.max(1, Math.floor(width * dpr * 0.5)),
        Math.max(1, Math.floor(height * dpr * 0.5)),
      );
    }
  }

  private sampleHeightAtLocal(localX: number, localZ: number, centerX: number): number {
    const lm = getLocalBiomeFactor(
      localX,
      localZ,
      centerX,
      this.biomeProgress,
      this.waveRadius,
      this.waveDirection,
    );
    return getTerrainHeight(localX, localZ, this.travelZ, lm);
  }

  private positionBronco(
    dt: number,
    waveBump: number,
    steerAngle: number,
    accelPitchOffset: number,
    isBraking: boolean,
    isReversing: boolean,
    driftYawOffset: number,
  ): void {
    const wz = -this.travelZ;
    const trailX = getTrailCenterX(wz);
    const broncoX = trailX + this.manualOffsetX;

    // Sample 4 exact rotated wheel footprints for authentic dune-climbing pitch & roll
    const cosY = Math.cos(this.broncoYaw);
    const sinY = Math.sin(this.broncoYaw);
    const halfTrack = 0.99;
    const frontZ = -1.36;
    const rearZ = 1.24;

    const flX = broncoX - halfTrack * cosY + frontZ * sinY;
    const flZ = halfTrack * sinY + frontZ * cosY;
    const frX = broncoX + halfTrack * cosY + frontZ * sinY;
    const frZ = -halfTrack * sinY + frontZ * cosY;
    const rlX = broncoX - halfTrack * cosY + rearZ * sinY;
    const rlZ = halfTrack * sinY + rearZ * cosY;
    const rrX = broncoX + halfTrack * cosY + rearZ * sinY;
    const rrZ = -halfTrack * sinY + rearZ * cosY;

    const hCenter = this.sampleHeightAtLocal(broncoX, 0, broncoX);
    const hFL = this.sampleHeightAtLocal(flX, flZ, broncoX);
    const hFR = this.sampleHeightAtLocal(frX, frZ, broncoX);
    const hRL = this.sampleHeightAtLocal(rlX, rlZ, broncoX);
    const hRR = this.sampleHeightAtLocal(rrX, rrZ, broncoX);

    const avgWheels = (hFL + hFR + hRL + hRR) * 0.25;
    const hGround = avgWheels * 0.65 + hCenter * 0.35;

    this.bronco.root.position.set(broncoX, hGround, 0);
    this.bronco.root.rotation.y = this.broncoYaw;

    const hFront = (hFL + hFR) * 0.5;
    const hRear = (hRL + hRR) * 0.5;
    const hLeft = (hFL + hRL) * 0.5;
    const hRight = (hFR + hRR) * 0.5;

    // Positive X rotation lifts front (-Z) upward; positive Z rotation lifts right (+X) upward
    const roadPitch = Math.atan2(hFront - hRear, 2.6);
    const roadRoll = Math.atan2(hRight - hLeft, 1.98);

    this.bronco.updateKinematics(
      dt,
      this.currentSpeed,
      steerAngle,
      roadRoll,
      roadPitch,
      waveBump,
      this.goatMode,
      accelPitchOffset,
      isBraking,
      isReversing,
      driftYawOffset,
    );

    const sprung = this.bronco.getSprungPitchRoll();
    this.pitchDeg = Math.round(THREE.MathUtils.radToDeg(sprung.pitchRad));
    this.rollDeg = Math.round(THREE.MathUtils.radToDeg(sprung.rollRad));
    this.speedKmh = Math.round(Math.abs(this.currentSpeed) * 3.6);
  }

  private computeTimeFactors(): {
    sunElevation: number;
    sunAzimuthCos: number;
    nightFactor: number;
    sunsetFactor: number;
  } {
    const hourAngle = ((this.timeOfDay - 6) / 24) * Math.PI * 2;
    const sunElevation = Math.sin(hourAngle); // +1 noon, 0 dawn/dusk, -1 midnight
    const sunAzimuthCos = Math.cos(hourAngle); // +1 dawn, 0 noon, -1 sunset
    const nightFactor = THREE.MathUtils.smoothstep(-sunElevation, 0.02, 0.34);
    const horizonBell = Math.exp(-Math.pow((sunElevation - 0.03) / 0.25, 2));
    const sunsetFactor = THREE.MathUtils.clamp(horizonBell * (1 - nightFactor * 0.72), 0, 1);
    _timeFactors.sunElevation = sunElevation;
    _timeFactors.sunAzimuthCos = sunAzimuthCos;
    _timeFactors.nightFactor = nightFactor;
    _timeFactors.sunsetFactor = sunsetFactor;
    return _timeFactors;
  }

  private updateSunDirection(
    b: number,
    sunElevation: number,
    sunAzimuthCos: number,
    nightFactor: number,
  ): void {
    // Arc smoothly across the sky from dawn (+X) -> overhead -> sunset (-X) while
    // landing in a dramatic desert/forest composition at default afternoon (14.5h)
    const arcRadius = 32;
    const xPos = sunAzimuthCos * arcRadius * 0.88 - 2.0;
    const yPos =
      sunElevation * arcRadius * 0.82 +
      THREE.MathUtils.lerp(1.5, 5.5, b) * (1 - nightFactor);
    const zPos =
      THREE.MathUtils.lerp(24, 18, b) * (0.55 + 0.45 * Math.abs(sunAzimuthCos));
    _sunDir.set(xPos, yPos, zPos);
  }

  private updateAtmosphere(
    sunGlareFactor: number,
    canopyDappleLight: number,
    nightFactor: number,
    sunsetFactor: number,
  ): void {
    const b = this.biomeProgress;

    // Smoothly transition key directional light from sun arc to high silver-blue moonlight at night
    _keyLightDir.copy(_sunDir);
    _keyLightDir.y = Math.max(_keyLightDir.y, 4.5);
    _keyLightDir.lerp(_moonLightDir, nightFactor);

    this.sunLight.position.copy(this.bronco.root.position).add(_keyLightDir);
    this.sunLight.target.position.copy(this.bronco.root.position);
    this.sunLight.color
      .copy(_desertSunColor)
      .lerp(_forestSunColor, b)
      .lerp(_sunsetSunColor, sunsetFactor * 0.85)
      .lerp(_nightMoonColor, nightFactor);

    const daySunIntensity = THREE.MathUtils.lerp(2.25, 1.92, b);
    const sunsetAdjusted = THREE.MathUtils.lerp(daySunIntensity, 1.62, sunsetFactor * 0.85);
    const nightAdjusted = THREE.MathUtils.lerp(sunsetAdjusted, 0.44, nightFactor);
    this.sunLight.intensity = nightAdjusted * THREE.MathUtils.lerp(canopyDappleLight, 1.0, nightFactor);

    this.hemiLight.color
      .copy(_desertSkyHemi)
      .lerp(_forestSkyHemi, b)
      .lerp(_sunsetSkyHemi, sunsetFactor * 0.78)
      .lerp(_nightSkyHemi, nightFactor);
    this.hemiLight.groundColor
      .copy(_desertGroundHemi)
      .lerp(_forestGroundHemi, b)
      .lerp(_sunsetGroundHemi, sunsetFactor * 0.72)
      .lerp(_nightGroundHemi, nightFactor);
    this.hemiLight.intensity = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(0.86, 0.90, b),
      0.34,
      nightFactor,
    );

    this.rimLight.color
      .copy(_desertRimColor)
      .lerp(_forestRimColor, b)
      .lerp(_sunsetRimColor, sunsetFactor * 0.82)
      .lerp(_nightRimColor, nightFactor);
    this.rimLight.intensity = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(0.68, 0.56, b),
      0.34,
      nightFactor,
    );

    // Calibrated outdoor IBL reflection intensity across Day, Sunset, and Night
    const dayEnvIntensity = THREE.MathUtils.lerp(0.92, 0.86, b);
    const sunsetEnvIntensity = THREE.MathUtils.lerp(dayEnvIntensity, 0.78, sunsetFactor * 0.85);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(sunsetEnvIntensity, 0.22, nightFactor);

    // Horizon-matched FogExp2 modulated smoothly for golden hour & deep night
    _tmpSunsetFog.copy(_sunsetDesertFog).lerp(_sunsetForestFog, b);
    _tmpNightFog.copy(_nightDesertFog).lerp(_nightForestFog, b);
    this.fog.color
      .copy(_desertFogColor)
      .lerp(_forestFogColor, b)
      .lerp(_tmpSunsetFog, sunsetFactor * 0.88)
      .lerp(_tmpNightFog, nightFactor);

    const baseFog = THREE.MathUtils.lerp(0.0112, 0.014, b);
    const weatherFogBoost = THREE.MathUtils.lerp(0.0022, 0.0062, b) * this.weatherMix;
    this.fog.density = baseFog + weatherFogBoost + nightFactor * 0.0022;
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.fog.color);
    }

    // Exposure adjusts smoothly across day, golden hour, and night without clipping clearcoat paint
    this.renderer.toneMappingExposure =
      THREE.MathUtils.lerp(1.01, 0.92, nightFactor) +
      sunsetFactor * 0.04 +
      sunGlareFactor * 0.07;

    // Tasteful HDR bloom: high threshold in daylight (keeps sand & clearcoat crisp),
    // warmer/richer glow at night for headlights, lightbar, camp lantern & campfire
    if (this.bloomPass) {
      this.bloomPass.threshold = THREE.MathUtils.lerp(1.35, 0.92, nightFactor);
      this.bloomPass.strength = THREE.MathUtils.lerp(0.15, 0.48, nightFactor);
    }

    // Update sky dome & vehicle headlights / roof LED lightbar
    this.skyDome.update(b, _sunDir, this.weatherMix, nightFactor, sunsetFactor, this.elapsed);
    this.bronco.setLights(this.lightsOn, b, nightFactor, this.weatherMix);
  }

  private updateCamera(dt: number, dx: number, dy: number): void {
    // Smooth FOV adjustments per camera mode (Photo Mode slider owns FOV while active)
    const targetFov = this.photoMode
      ? this.cameraFov
      : this.cameraPreset === 'cockpit'
        ? 58
        : this.cameraPreset === 'wheel'
          ? 46
          : 44;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      this.camera.updateProjectionMatrix();
    }

    if (this.cameraPreset === 'cockpit') {
      // Only Cockpit POV needs fresh sprung cabin matrixWorld before computing camera mount
      this.bronco.bodyGroup.updateWorldMatrix(true, false);
      _targetCamPos.copy(COCKPIT_EYE_LOCAL).applyMatrix4(this.bronco.bodyGroup.matrixWorld);
      _targetLookAt.copy(COCKPIT_LOOK_LOCAL).applyMatrix4(this.bronco.bodyGroup.matrixWorld);

      if (this.cockpitSnapPending) {
        this.camera.position.copy(_targetCamPos);
        this.controls.target.copy(_targetLookAt);
        this.cockpitSnapPending = false;
      } else {
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _targetCamPos.x, 22, dt);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _targetCamPos.y, 20, dt);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _targetCamPos.z, 22, dt);

        this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _targetLookAt.x, 15, dt);
        this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _targetLookAt.y, 15, dt);
        this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _targetLookAt.z, 15, dt);
      }

      // Subtle damped cockpit roll coupling so cabin leans naturally without motion sickness
      const sprung = this.bronco.getSprungPitchRoll();
      _cockpitUp.set(0, 1, 0).applyAxisAngle(_zAxis, sprung.rollRad * 0.42);
      _cockpitUp.applyAxisAngle(_yAxis, this.broncoYaw);
      this.camera.up.lerp(_cockpitUp, 1 - Math.exp(-10 * dt)).normalize();
      this.camera.lookAt(this.controls.target);
      return;
    }

    // External camera modes keep user orbit relative to Bronco motion
    this.camera.position.x += dx;
    this.camera.position.y += dy;
    this.controls.target.x += dx;
    this.controls.target.y += dy;

    if (this.cameraPreset === 'wheel' && !this.userOrbitedPreset) {
      // Lock cleanly to front-left wheel & Bilstein coilover in Bronco root yaw frame
      _rotatedOffset.copy(WHEEL_CAM_LOCAL).applyAxisAngle(_yAxis, this.broncoYaw);
      _rotatedLook.copy(WHEEL_LOOK_LOCAL).applyAxisAngle(_yAxis, this.broncoYaw);
      _targetCamPos.copy(this.bronco.root.position).add(_rotatedOffset);
      _targetLookAt.copy(this.bronco.root.position).add(_rotatedLook);

      const damp = this.cameraTransitionActive ? 7.5 : 14;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _targetCamPos.x, damp, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _targetCamPos.y, damp, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _targetCamPos.z, damp, dt);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _targetLookAt.x, damp, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _targetLookAt.y, damp, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _targetLookAt.z, damp, dt);

      if (
        this.cameraTransitionActive &&
        this.camera.position.distanceToSquared(_targetCamPos) < 0.01
      ) {
        this.cameraTransitionActive = false;
      }
    } else if (this.cameraPreset === 'chase' && !this.userOrbitedPreset) {
      // Chase cam gently tracks vehicle heading so manual off-trail dune driving feels intuitive
      const cfg = PRESET_TRANSFORMS.chase;
      _rotatedOffset.copy(cfg.offset).applyAxisAngle(_yAxis, this.broncoYaw);
      _rotatedLook.copy(cfg.lookAtOffset).applyAxisAngle(_yAxis, this.broncoYaw);
      _targetCamPos.copy(this.bronco.root.position).add(_rotatedOffset);
      _targetLookAt.copy(this.bronco.root.position).add(_rotatedLook);

      const damp = this.cameraTransitionActive ? 5.2 : 4.2;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _targetCamPos.x, damp, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _targetCamPos.y, damp, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _targetCamPos.z, damp, dt);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _targetLookAt.x, damp, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _targetLookAt.y, damp, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _targetLookAt.z, damp, dt);

      if (
        this.cameraTransitionActive &&
        this.camera.position.distanceToSquared(_targetCamPos) < 0.015
      ) {
        this.cameraTransitionActive = false;
      }
    } else if (this.cameraTransitionActive) {
      const cfg =
        this.cameraPreset === 'wheel'
          ? { offset: WHEEL_CAM_LOCAL, lookAtOffset: WHEEL_LOOK_LOCAL }
          : PRESET_TRANSFORMS[this.cameraPreset];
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
  }

  private step(dt: number): void {
    const isFrozen = this.photoMode && this.photoFrozen;
    const simDt = isFrozen ? 0 : dt;
    this.elapsed += simDt;

    // 1. Advance biome transfer if active (smooth cinematic ~3.3s radial wave sweep)
    if (this.isTransferring && simDt > 0) {
      const targetVal = this.targetBiome === 'forest' ? 1 : 0;
      const rate = 0.3;
      const dir = targetVal > this.biomeProgress ? 1 : -1;
      this.biomeProgress = THREE.MathUtils.clamp(
        this.biomeProgress + dir * rate * simDt,
        0,
        1,
      );

      if (Math.abs(this.biomeProgress - targetVal) < 0.001) {
        this.biomeProgress = targetVal;
        this.isTransferring = false;
        this.emitSnapshot();
      } else {
        this.snapshotThrottleTimer += simDt;
        if (this.snapshotThrottleTimer > 0.06) {
          this.snapshotThrottleTimer = 0;
          this.emitSnapshot();
        }
      }
    }

    const normalizedSweep =
      this.waveDirection >= 0 ? this.biomeProgress : 1 - this.biomeProgress;
    this.waveRadius = THREE.MathUtils.lerp(-4, 78, normalizedSweep);

    const endpointBell = Math.sin(this.biomeProgress * Math.PI);
    const targetWaveIntensity = endpointBell * (this.isTransferring ? 1.0 : 0.72);
    this.waveIntensity = THREE.MathUtils.damp(this.waveIntensity, targetWaveIntensity, 8, simDt);

    const waveBump =
      this.waveRadius > -2 && this.waveRadius < 12
        ? Math.exp(-Math.pow((this.waveRadius - 2.5) / 3.8, 2)) * this.waveIntensity
        : 0;

    // 2. Drive physics (Manual WASD/Arrows off-road driving vs Autopilot G.O.A.T. cruising)
    const goat = GOAT_MODE_MAP[this.goatMode];
    let steerAngle = 0;
    let accelPitchOffset = 0;
    let isBraking = false;
    let isReversing = false;
    let driftYawOffset = 0;

    if (simDt > 0) {
      if (this.driveMode === 'manual') {
        const { forward, backward, left, right } = this.keys;
        // Keyboard wins while pressed; otherwise the virtual stick / pedals drive the analog input
        const keyThrottle = (forward ? 1 : 0) - (backward ? 1 : 0);
        const keySteer = (left ? 1 : 0) - (right ? 1 : 0);
        const throttleInput = keyThrottle !== 0 ? keyThrottle : this.virtualInput.throttle;
        const steerInput = keySteer !== 0 ? keySteer : this.virtualInput.steer;
        const shift = this.keys.shift || this.virtualInput.drift;
        // Partial stick / pedal tilt gives progressive off-road throttle and braking
        const throttleMag = Math.abs(throttleInput);
        const maxSpeed = goat.maxManualSpeed * (shift && throttleInput > 0 ? 1.08 : 1.0);
        const maxReverse = this.goatMode === 'rock' ? -3.4 : this.goatMode === 'baja' ? -6.5 : -5.0;

        if (throttleInput > 0) {
          if (this.currentSpeed < -0.1) {
            this.currentSpeed = Math.min(0, this.currentSpeed + 18.0 * throttleMag * simDt);
            isBraking = true;
            accelPitchOffset = -0.04;
          } else {
            const boost = shift ? 1.18 : 1.0;
            const prevSpd = this.currentSpeed;
            this.currentSpeed = Math.min(
              maxSpeed,
              this.currentSpeed + goat.accelRate * boost * throttleMag * simDt,
            );
            const actualAccel = (this.currentSpeed - prevSpd) / Math.max(0.001, simDt);
            accelPitchOffset = THREE.MathUtils.clamp(actualAccel * 0.0046, 0, 0.048);
          }
        } else if (throttleInput < 0) {
          if (this.currentSpeed > 0.35) {
            this.currentSpeed = Math.max(0, this.currentSpeed - 17.5 * throttleMag * simDt);
            isBraking = true;
            accelPitchOffset = -0.062;
          } else {
            this.currentSpeed = Math.max(
              maxReverse,
              this.currentSpeed - goat.accelRate * 0.85 * throttleMag * simDt,
            );
            isReversing = this.currentSpeed < -0.15;
            accelPitchOffset = -0.024;
          }
        } else if (shift) {
          // Handbrake slide deceleration when Shift pressed without throttle
          const brakeRate = 12.5;
          if (Math.abs(this.currentSpeed) > 0.35) {
            isBraking = true;
            accelPitchOffset = this.currentSpeed > 0 ? -0.045 : 0.03;
          }
          if (this.currentSpeed > 0) {
            this.currentSpeed = Math.max(0, this.currentSpeed - brakeRate * simDt);
          } else {
            this.currentSpeed = Math.min(0, this.currentSpeed + brakeRate * simDt);
          }
        } else {
          // Natural off-road rolling resistance
          const drag = this.goatMode === 'mud' ? 4.4 : this.goatMode === 'rock' ? 5.2 : 2.5;
          this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, drag, simDt);
          isReversing = this.currentSpeed < -0.15;
        }

        // Responsive manual steering + lateral off-trail dune climbing
        const absSpeed = Math.abs(this.currentSpeed);
        steerAngle = steerInput * (shift ? 0.56 : 0.44);

        if (absSpeed > 0.12) {
          const dirSign = this.currentSpeed >= 0 ? 1 : -1;
          const turnAuthority = Math.min(1, absSpeed / 3.4);
          const turnRate = steerInput * dirSign * (1.32 + (shift ? 0.62 : 0)) * turnAuthority;
          this.broncoYaw += turnRate * simDt;

          // Gentle caster self-alignment toward trail direction when wheel is straight
          if (steerInput === 0) {
            const trailYaw = Math.atan2(getTrailSlopeX(-this.travelZ), 1);
            this.broncoYaw = THREE.MathUtils.damp(this.broncoYaw, trailYaw, 0.38, simDt);
          }
        }

        // Smooth outer boundary guidance near ±22m flanking dunes
        if (this.manualOffsetX > 19.2 && this.broncoYaw < 0.05) {
          this.broncoYaw = THREE.MathUtils.damp(this.broncoYaw, 0.08, 4.5, simDt);
        } else if (this.manualOffsetX < -19.2 && this.broncoYaw > -0.05) {
          this.broncoYaw = THREE.MathUtils.damp(this.broncoYaw, -0.08, 4.5, simDt);
        }
        this.broncoYaw = THREE.MathUtils.clamp(this.broncoYaw, -0.92, 0.92);

        // Integrate 2D world displacement along Bronco heading
        const prevBroncoX = getTrailCenterX(-this.travelZ) + this.manualOffsetX;
        this.travelZ += this.currentSpeed * Math.cos(this.broncoYaw) * simDt;
        const nextWorldX = prevBroncoX - Math.sin(this.broncoYaw) * this.currentSpeed * simDt;
        const nextTrailX = getTrailCenterX(-this.travelZ);
        this.manualOffsetX = THREE.MathUtils.clamp(nextWorldX - nextTrailX, -22, 22);

        // Handbrake drift slip angle & dust boost
        const drifting = shift && absSpeed > 2.0 && (Math.abs(steerInput) > 0.05 || throttleInput > 0);
        this.driftIntensity = THREE.MathUtils.damp(
          this.driftIntensity,
          drifting ? 1.0 : 0.0,
          7.5,
          simDt,
        );
        driftYawOffset = steerInput * 0.28 * this.driftIntensity;
      } else {
        // Autopilot cruising / parked (smoothly returns off-trail offset back to trail centerline)
        const targetSpeed = this.isCruising ? goat.cruiseSpeed : 0;
        const prevSpd = this.currentSpeed;
        this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, targetSpeed, 3.6, simDt);
        if (this.currentSpeed < prevSpd - 0.12 && !this.isCruising && this.currentSpeed > 0.4) {
          isBraking = true;
          accelPitchOffset = -0.032;
        }

        this.travelZ += this.currentSpeed * simDt;
        const wz = -this.travelZ;
        const slopeX = getTrailSlopeX(wz);
        const trailYaw = Math.atan2(slopeX, 1);

        // Smoothly damp manual off-trail excursion back toward trail center (0)
        const prevOffset = this.manualOffsetX;
        if (Math.abs(this.manualOffsetX) > 0.002) {
          const returnRate = this.currentSpeed > 0.4 ? 1.85 : 0.9;
          this.manualOffsetX = THREE.MathUtils.damp(this.manualOffsetX, 0, returnRate, simDt);
        } else {
          this.manualOffsetX = 0;
        }
        const lateralReturnVel = (this.manualOffsetX - prevOffset) / Math.max(0.001, simDt);
        const returnYawBias =
          this.currentSpeed > 0.5
            ? THREE.MathUtils.clamp(-lateralReturnVel / (this.currentSpeed + 2.5), -0.42, 0.42)
            : 0;
        const targetYaw = trailYaw + returnYawBias;
        this.broncoYaw = THREE.MathUtils.damp(this.broncoYaw, targetYaw, 4.5, simDt);

        const aheadSlope = getTrailSlopeX(wz - 4.5);
        steerAngle = THREE.MathUtils.clamp(
          (aheadSlope - slopeX) * 2.2 + returnYawBias * 0.85,
          -0.38,
          0.38,
        );

        this.driftIntensity = THREE.MathUtils.damp(this.driftIntensity, 0, 6.5, simDt);
      }
    }

    // 3. Position Bronco with 4-wheel rotated footprint terrain grounding
    _prevBroncoPos.copy(this.bronco.root.position);
    this.positionBronco(
      simDt,
      waveBump,
      steerAngle,
      accelPitchOffset,
      isBraking,
      isReversing,
      driftYawOffset,
    );
    // Keep open-air roof/door transitions responsive even while frozen in Photo Mode
    this.bronco.updateOpenAir(dt);

    const dx = this.bronco.root.position.x - _prevBroncoPos.x;
    const dy = this.bronco.root.position.y - _prevBroncoPos.y;

    // 4. Update Camera (stays live even while frozen in Photo Mode!)
    this.updateCamera(dt, dx, dy);

    // 5. Update Camp Mode procedural rig & grounded stone-ring campfire
    this.camp.update(
      simDt,
      this.elapsed,
      this.campMode,
      this.bronco.root.position,
      this.broncoYaw,
      this.travelZ,
      this.biomeProgress,
      this.waveRadius,
      this.waveDirection,
    );

    // 6. Smartly throttled live 12" Cabin Infotainment Screen redraws by camera visibility & value delta
    if (this.cameraPreset !== 'aerial' && this.cameraPreset !== 'wheel') {
      const dashInterval = this.cameraPreset === 'cockpit' ? 1 / 15 : 0.25;
      this.dashUpdateTimer += dt;
      if (this.dashDirty || this.dashUpdateTimer >= dashInterval) {
        this.dashUpdateTimer = 0;
        this.dashDirty = false;
        const dashChanged =
          Math.abs(this.travelZ - this.lastDashTravelZ) > 0.02 ||
          Math.abs(this.manualOffsetX - this.lastDashOffset) > 0.01 ||
          this.pitchDeg !== this.lastDashPitch ||
          this.rollDeg !== this.lastDashRoll ||
          Math.abs(this.biomeProgress - this.lastDashBiome) > 0.005 ||
          goat.shortLabel !== this.lastDashGoat ||
          this.speedKmh !== this.lastDashSpeed;
        if (dashChanged) {
          this.lastDashTravelZ = this.travelZ;
          this.lastDashOffset = this.manualOffsetX;
          this.lastDashPitch = this.pitchDeg;
          this.lastDashRoll = this.rollDeg;
          this.lastDashBiome = this.biomeProgress;
          this.lastDashGoat = goat.shortLabel;
          this.lastDashSpeed = this.speedKmh;
          this.textures.updateDashScreen(
            this.travelZ,
            this.manualOffsetX,
            this.pitchDeg,
            this.rollDeg,
            this.biomeProgress,
            goat.shortLabel,
            this.speedKmh,
          );
        }
      }
    }

    // 7. Throttled HUD Telemetry updates (~10 Hz when values change)
    this.telemetryTimer += simDt;
    if (this.telemetryTimer >= 0.1) {
      this.telemetryTimer = 0;
      if (
        this.speedKmh !== this.lastEmittedSpeed ||
        this.pitchDeg !== this.lastEmittedPitch ||
        this.rollDeg !== this.lastEmittedRoll
      ) {
        this.emitSnapshot();
      }
    }

    // 8. Update GPU terrain uniforms, atmospheric weather, lighting, biome props, particles & audio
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

    // Compute 24h solar arc & twilight/night factors before updating atmosphere & sky
    const { sunElevation, sunAzimuthCos, nightFactor, sunsetFactor } = this.computeTimeFactors();
    this.updateSunDirection(this.biomeProgress, sunElevation, sunAzimuthCos, nightFactor);

    const { sunGlareFactor, canopyDappleLight } = this.atmosphere.update(
      simDt,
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
      nightFactor,
      sunsetFactor,
    );

    this.updateAtmosphere(sunGlareFactor, canopyDappleLight, nightFactor, sunsetFactor);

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
      simDt,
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
      nightFactor,
      this.goatMode,
      this.driftIntensity,
    );

    this.audio.update(
      this.biomeProgress,
      isFrozen ? 0 : this.currentSpeed,
      this.goatMode,
      isFrozen ? 0 : this.driftIntensity,
      this.camp.getDeployProgress(),
    );
  }

  private renderFrame(): void {
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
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
    this.stopLoop();
    if (this.disposed || document.hidden || !this.shadersReady) return;
    const tick = () => {
      if (this.disposed || document.hidden) return;
      const now = performance.now();
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.1);

      this.step(dt);
      this.renderFrame();

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.frameId = 0;
  }

  public dispose(): void {
    this.disposed = true;
    this.stopLoop();

    window.removeEventListener('resize', this.handleResizeBound);
    document.removeEventListener('visibilitychange', this.handleVisibilityChangeBound);
    window.removeEventListener('keydown', this.handleKeyDownBound);
    window.removeEventListener('keyup', this.handleKeyUpBound);
    window.removeEventListener('blur', this.handleWindowBlurBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLostBound);
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.handleContextRestoredBound,
    );

    this.controls.dispose();
    this.terrain.dispose();
    this.skyDome.dispose();
    this.camp.dispose();
    this.bronco.dispose();
    this.biomeProps.dispose();
    this.particles.dispose();
    this.atmosphere.dispose();
    this.textures.dispose();
    this.audio.dispose();
    this.envRT.dispose();
    if (this.bloomPass) {
      this.bloomPass.dispose();
      this.bloomPass = null;
    }
    if (this.outputPass) {
      this.outputPass.dispose();
      this.outputPass = null;
    }
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
