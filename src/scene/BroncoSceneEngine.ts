import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  BRONCO_PAINTS,
  DADAO_MODE_MAP,
  DADAO_PAINTS,
  DADAO_POWERTRAIN_MAP,
  DEFAULT_DADAO_PAINT_ID,
  GOAT_MODE_MAP,
  type BiomeTarget,
  type CameraPresetId,
  type DadaoDamperModeId,
  type DadaoModeId,
  type DadaoPowertrainId,
  type PhotoAspect,
  type DriveMode,
  type GoatModeId,
  type PaintFinish,
  type SceneSnapshot,
  type SceneViewMode,
  type TestDrivePhase,
} from '../types/scene';
import {
  DEFAULT_BRONCO_PLATE,
  DEFAULT_DADAO_PLATE,
  VEHICLE_CONFIG_VERSION,
  normalizeVehicleConfig,
  sanitizeLicensePlate,
  type RimStyleId,
  type TireSpecId,
  type VehicleConfig,
} from '../types/catalog';
import {
  CONFIG_CARD_HEIGHT,
  CONFIG_CARD_WIDTH,
  renderConfigCardOnCanvas,
  type ConfigCardPayload,
} from '../utils/configCardRenderer';
import { detectPadOrTouchDevice } from '../utils/deviceInput';
import { createAtmosphericEffects, type AtmosphericEffectsSystem } from './atmosphere';
import { OverlandAudioEngine } from './audio';
import {
  createBiomePropsSystem,
  type BiomePropsSystem,
  type PropCollider,
} from './biomeProps';
import { createBroncoModel, type BroncoModelHandle } from './broncoModel';
import { createCampModeSystem, type CampModeSystem } from './campMode';
import { createDadaoModel, type DadaoModelHandle } from './dadaoModel';
import {
  createMultiTimeEnvIbl,
  type EnvIblPreset,
  type MultiTimeEnvIbl,
} from './envIbl';
import { createSceneParticles, type SceneParticlesSystem } from './particles';
import {
  createMorphTerrain,
  createSkyDome,
  getLocalBiomeWeights,
  getTerrainHeight,
  getTrailCenterX,
  getTrailSlopeX,
  type MorphTerrainSystem,
  type SkyDomeSystem,
} from './terrain';
import { createProceduralTextures, type ProceduralTexturePack } from './textures';
import type { OverlandVehicleHandle, VehicleKinematicsState, VehicleRigId } from './vehicleRig';

interface CameraPresetTransform {
  offset: THREE.Vector3;
  lookAtOffset: THREE.Vector3;
}

export interface DriveReadyHook {
  id: string;
  prepare(): void;
  isReady(): boolean;
}

export type VehicleConfigInput = Partial<Omit<VehicleConfig, 'bronco' | 'dadao'>> & {
  bronco?: Partial<VehicleConfig['bronco']>;
  dadao?: Partial<VehicleConfig['dadao']>;
};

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

// Pre-allocated local camera mount scratch vectors (adapted dynamically per active vehicle meta)
const _cockpitEyeLocal = new THREE.Vector3(-0.41, 1.66, 0.24);
const _cockpitLookLocal = new THREE.Vector3(-0.22, 1.44, -9.5);
const _wheelCamLocal = new THREE.Vector3(-2.12, 0.64, -0.22);
const _wheelLookLocal = new THREE.Vector3(-0.82, 0.58, -1.42);

// Pre-allocated scratch colors & vectors for zero GC inside render loop
const _desertSunColor = new THREE.Color(0xffe1b5);
const _forestSunColor = new THREE.Color(0xe6f2dc);
const _snowSunColor = new THREE.Color(0xeaf4ff);
const _sunsetSunColor = new THREE.Color(0xff8e47);
const _nightMoonColor = new THREE.Color(0x7096cc);

const _desertSkyHemi = new THREE.Color(0x88c2eb);
const _forestSkyHemi = new THREE.Color(0x88b0aa);
const _snowSkyHemi = new THREE.Color(0x9ec0e6);
const _sunsetSkyHemi = new THREE.Color(0xc46b5c);
const _nightSkyHemi = new THREE.Color(0x1c2e4f);

const _desertGroundHemi = new THREE.Color(0xc48248);
const _forestGroundHemi = new THREE.Color(0x2c422c);
const _snowGroundHemi = new THREE.Color(0xc2d5e8);
const _sunsetGroundHemi = new THREE.Color(0x5a3524);
const _nightGroundHemi = new THREE.Color(0x0d151e);

const _desertFogColor = new THREE.Color(0xe2bf98);
const _forestFogColor = new THREE.Color(0x9fb5ad);
const _snowFogColor = new THREE.Color(0xcadce9);
const _sunsetDesertFog = new THREE.Color(0xc97450);
const _sunsetForestFog = new THREE.Color(0x7c5a5c);
const _sunsetSnowFog = new THREE.Color(0x9c7b8e);
const _nightDesertFog = new THREE.Color(0x0c1422);
const _nightForestFog = new THREE.Color(0x0a161c);
const _nightSnowFog = new THREE.Color(0x101d32);
const _tmpSunsetFog = new THREE.Color();
const _tmpNightFog = new THREE.Color();

const _desertRimColor = new THREE.Color(0xffcfa0);
const _forestRimColor = new THREE.Color(0xbce0d2);
const _snowRimColor = new THREE.Color(0xd6ebff);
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
const _sampleWeights = new THREE.Vector3(1, 0, 0);
const _impactPos = new THREE.Vector3();
const _shakeOffset = new THREE.Vector3();
const _timeFactors = {
  sunElevation: 0,
  sunAzimuthCos: 0,
  nightFactor: 0,
  sunsetFactor: 0,
};

// Pre-allocated scratch objects for zero-GC vehicle swaps
const _swapKinematics: VehicleKinematicsState = {
  suspTime: 0,
  steer: 0,
  roll: 0,
  pitch: 0,
  heave: 0,
  driftYaw: 0,
  wheelSpin: 0,
  brakeGlow: 0,
  reverseGlow: 0,
};

function biomeTargetToVec(target: BiomeTarget, out: THREE.Vector3): THREE.Vector3 {
  if (target === 'forest') return out.set(0, 1, 0);
  if (target === 'snow') return out.set(0, 0, 1);
  return out.set(1, 0, 0);
}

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

function pngBlobFromDataUrl(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  const base64 = dataUrl.slice(comma + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: 'image/png' });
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
  private broncoRig: BroncoModelHandle;
  private dadaoRig: DadaoModelHandle;
  private activeRig: OverlandVehicleHandle;
  private activeVehicle: VehicleRigId = 'bronco';
  private camp: CampModeSystem;
  private biomeProps: BiomePropsSystem;
  private particles: SceneParticlesSystem;
  private atmosphere: AtmosphericEffectsSystem;
  private audio: OverlandAudioEngine;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private fog: THREE.FogExp2;
  private envIbl: MultiTimeEnvIbl;
  private envIblPreset: EnvIblPreset = 'day';
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;
  private lastFrameCalls = 0;
  private lastFrameTriangles = 0;

  private onSnapshot: (snap: SceneSnapshot) => void;
  private snapshotThrottleTimer = 0;
  private snapshotBatchDepth = 0;
  private snapshotDirty = false;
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
  private dadaoMode: DadaoModeId = 'eco';
  private crawlControl = false;
  private tankTurn = false;
  private tankTurnSteerInput = 0;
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

  // 3-Biome radial transfer state (Desert / Forest / Alpine Snow)
  private biomeProgress = 0; // Legacy 0..1 progress (0 = Desert, 1 = Forest/Snow)
  private targetBiome: BiomeTarget = 'desert';
  private fromBiomeVec = new THREE.Vector3(1, 0, 0);
  private toBiomeVec = new THREE.Vector3(1, 0, 0);
  private currentBiomeVec = new THREE.Vector3(1, 0, 0);
  private waveProgress = 1;
  private isTransferring = false;
  private waveDirection = 1; // +1 away from Desert, -1 toward Desert
  private waveRadius = -10;
  private waveIntensity = 0;

  // Environment Contact Physics & Impulse Solver state (zero-GC pre-allocated buffers)
  private colliderQueryOut: PropCollider[] = Array.from({ length: 48 }, () => ({
    x: 0,
    z: 0,
    radius: 0,
    kind: 'rock',
  }));
  private impactPitchShock = 0;
  private impactRollShock = 0;
  private impactPitchVel = 0;
  private impactRollVel = 0;
  private cameraTrauma = 0;
  private lastSolidImpactTime = -10;
  private lastBrushFxTime = -10;
  private lastImpact: { kind: string; intensity: number; timestamp: number } | null = null;

  // Interactive toggles
  private isCruising = true;
  private lightsOn = true;
  private weatherEnabled = true;
  private weatherMix = 1.0;
  private cameraPreset: CameraPresetId = 'hero';
  private audioEnabled = false;
  private cameraTransitionActive = false;
  private userOrbitedPreset = false;
  private cockpitSnapPending = false;

  // Smooth viewport safe-area view offset state (scalars, zero-GC)
  private viewportWidth = 0;
  private viewportHeight = 0;
  private targetViewOffsetX = 0;
  private targetViewOffsetY = 0;
  private currentViewOffsetX = 0;
  private currentViewOffsetY = 0;

  // Per-vehicle paint finish memory (Bronco & Dadao keep strictly separate palettes)
  private broncoPaint: PaintFinish = BRONCO_PAINTS[0];
  private dadaoPaint: PaintFinish =
    DADAO_PAINTS.find((p) => p.id === DEFAULT_DADAO_PAINT_ID) ?? DADAO_PAINTS[0];

  // Per-vehicle wheel/tire memory (Bronco & Dadao keep strictly separate SKUs)
  private broncoTireSpec: TireSpecId = '35-mt';
  private broncoRimStyle: RimStyleId = 'beadlock';
  private dadaoTireSpec: TireSpecId = '32-at';
  private dadaoRimStyle: RimStyleId = 'factory-alloy';

  // One-click test drive FSM & pluggable readiness hooks
  private testDrivePhase: TestDrivePhase = 'idle';
  private testDriveElapsed = 0;
  private testDriveActive = false;
  private driveReadyHooks: DriveReadyHook[] = [];

  // Quick Wins state: 24h Day/Night, Open-Air, Custom License Plate & Photo Mode
  private timeOfDay = 14.5;
  private roofOff = false;
  private doorsOff = false;
  private broncoLicensePlate = DEFAULT_BRONCO_PLATE;
  private dadaoLicensePlate = DEFAULT_DADAO_PLATE;
  private broncoWinch = true;
  private broncoRoofGear = true;
  private photoMode = false;
  private photoFrozen = false;
  private cameraFov = 44;

  // Authentic JMC Dadao 敢探者 factory configuration (decoupled from Bronco open-air state)
  private dadaoPowertrain: DadaoPowertrainId = 'diesel-25t';
  private dadaoDamper: DadaoDamperModeId = 'overland';
  private dadaoMobox = false;
  private dadaoTailgateOpen = false;
  private dadaoSnorkel = true;

  // Zero-jolt vehicle swap smoothing state
  private vehicleSwapHeightBlend = 0;
  private lastSteerAngle = 0;
  private lastAccelPitchOffset = 0;
  private lastIsBraking = false;
  private lastIsReversing = false;
  private lastDriftYawOffset = 0;
  private dashBlockTimer = 0;

  // Bound event listeners for clean teardown
  private handleResizeBound: () => void;
  private handleVisibilityChangeBound: () => void;
  private handleContextLostBound: (e: Event) => void;
  private handleContextRestoredBound: () => void;
  private handleKeyDownBound: (e: KeyboardEvent) => void;
  private handleKeyUpBound: (e: KeyboardEvent) => void;
  private handleWindowBlurBound: () => void;

  constructor(
    container: HTMLElement,
    onSnapshot: (snap: SceneSnapshot) => void,
    initialConfig?: Partial<VehicleConfig>,
  ) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.isSoftwareGl = detectSoftwareGl();
    this.isTouchDevice = detectPadOrTouchDevice();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.viewportWidth = width;
    this.viewportHeight = height;
    const initialDpr = this.getTargetPixelRatio(width, height);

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
    this.renderer.info.autoReset = false;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // 2. Scene, Fog & 3-Preset Procedural Outdoor PMREM Reflection Maps (zero runtime re-bake)
    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(_desertFogColor.getHex(), 0.0115);
    this.scene.fog = this.fog;
    this.scene.background = _desertFogColor.clone();

    this.envIbl = createMultiTimeEnvIbl(this.renderer);
    this.envIblPreset = 'day';
    this.scene.environment = this.envIbl.getTexture('day');
    this.scene.environmentIntensity = 1.0;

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
      // User grabbed the camera during the launch blend: land the FSM but keep cruising
      if (this.testDrivePhase === 'camera-blend') {
        this.testDrivePhase = 'idle';
        this.testDriveElapsed = 0;
        this.emitSnapshot();
      }
    });

    // 4. Three-Point + Outdoor Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(_desertSkyHemi, _desertGroundHemi, 0.85);
    this.hemiLight.position.set(0, 40, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(_desertSunColor, 2.25);
    this.sunLight.position.set(22, 24, -18);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    const d = 13.5;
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
    const bootCfg = normalizeVehicleConfig(initialConfig).config;
    this.activeVehicle = bootCfg.vehicle;
    if (bootCfg.vehicle === 'dadao') {
      this.dadaoPaint =
        DADAO_PAINTS.find((p) => p.id === bootCfg.paintId) ?? this.dadaoPaint;
      this.dadaoLicensePlate = bootCfg.licensePlate;
      this.dadaoTireSpec = bootCfg.tireSpec;
      this.dadaoRimStyle = bootCfg.rimStyle;
    } else {
      this.broncoPaint =
        BRONCO_PAINTS.find((p) => p.id === bootCfg.paintId) ?? this.broncoPaint;
      this.broncoLicensePlate = bootCfg.licensePlate;
      this.broncoTireSpec = bootCfg.tireSpec;
      this.broncoRimStyle = bootCfg.rimStyle;
    }
    this.roofOff = bootCfg.bronco.roofOff;
    this.doorsOff = bootCfg.bronco.doorsOff;
    this.broncoWinch = bootCfg.bronco.winch;
    this.broncoRoofGear = bootCfg.bronco.roofGear;
    this.dadaoPowertrain = bootCfg.dadao.powertrain;
    this.dadaoDamper = bootCfg.dadao.damper;
    this.dadaoMobox = bootCfg.dadao.mobox;
    this.dadaoTailgateOpen = bootCfg.dadao.tailgateOpen;
    this.dadaoSnorkel = bootCfg.dadao.snorkel;

    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.skyDome = createSkyDome();
    this.scene.add(this.skyDome.mesh);

    this.terrain = createMorphTerrain(this.textures);
    this.scene.add(this.terrain.mesh);

    this.broncoRig = createBroncoModel(this.textures, this.broncoPaint, this.isSoftwareGl);
    this.broncoRig.setLights(this.lightsOn, 0);
    this.scene.add(this.broncoRig.root);

    // Pre-build JMC Dadao rig alongside Bronco for < 1 ms zero-stall vehicle switching.
    // warmupAndStart() temporarily enables all sub-meshes for full GPU pre-compilation.
    this.dadaoRig = createDadaoModel(this.dadaoPaint, this.textures);
    this.dadaoRig.setLights(this.lightsOn, 0);
    this.dadaoRig.setFactoryConfig({
      damper: this.dadaoDamper,
      snorkel: this.dadaoSnorkel,
    });
    this.scene.add(this.dadaoRig.root);

    this.activeRig = this.activeVehicle === 'dadao' ? this.dadaoRig : this.broncoRig;
    this.broncoRig.root.visible = this.activeVehicle === 'bronco';
    this.dadaoRig.root.visible = this.activeVehicle === 'dadao';

    if (this.broncoLicensePlate !== DEFAULT_BRONCO_PLATE) {
      this.textures.updateVehicleLicensePlate('bronco', this.broncoLicensePlate);
    }
    if (this.dadaoLicensePlate !== DEFAULT_DADAO_PLATE) {
      this.textures.updateVehicleLicensePlate('dadao', this.dadaoLicensePlate);
    }

    // Snap both rigs to the cold-start config so frame 1 never flashes defaults or animations.
    const broncoBootConfig: VehicleConfig = {
      ...bootCfg,
      vehicle: 'bronco',
      paintId: this.broncoPaint.id,
      licensePlate: this.broncoLicensePlate,
      tireSpec: this.broncoTireSpec,
      rimStyle: this.broncoRimStyle,
    };
    this.broncoRig.applyConfig(broncoBootConfig, { immediate: true });
    const dadaoBootConfig: VehicleConfig = {
      ...bootCfg,
      vehicle: 'dadao',
      paintId: this.dadaoPaint.id,
      licensePlate: this.dadaoLicensePlate,
      tireSpec: this.dadaoTireSpec,
      rimStyle: this.dadaoRimStyle,
    };
    this.dadaoRig.applyConfig(dadaoBootConfig, { immediate: true });

    this.camp = createCampModeSystem(this.textures);
    this.camp.setVehicleMeta(this.activeRig.meta);
    // camp.vehicleGroup stays permanently on the scene root: a vehicle swap must never mutate
    // the scene graph or move its 2 PointLights between subtrees.
    this.scene.add(this.camp.vehicleGroup);
    this.scene.add(this.camp.worldGroup);

    this.biomeProps = createBiomePropsSystem();
    this.scene.add(this.biomeProps.group);

    this.particles = createSceneParticles(this.textures);
    this.scene.add(this.particles.group);

    this.atmosphere = createAtmosphericEffects(this.textures);
    this.scene.add(this.atmosphere.group);

    this.audio = new OverlandAudioEngine();
    this.audio.setVehicleProfile(this.activeVehicle);
    this.audio.setDadaoPowertrain(this.dadaoPowertrain);

    this.registerDefaultDriveReadyHooks();

    // Initialize vehicle position on trail & hero camera framing
    this.broncoYaw = Math.atan2(getTrailSlopeX(0), 1);
    this.positionBronco(0.016, 0, 0, 0, false, false, 0);
    this.dadaoRig.root.position.copy(this.activeRig.root.position);
    this.dadaoRig.root.rotation.y = this.broncoYaw;
    _prevBroncoPos.copy(this.activeRig.root.position);
    const heroCfg = PRESET_TRANSFORMS.hero;
    this.camera.position.copy(this.activeRig.root.position).add(heroCfg.offset);
    this.controls.target.copy(this.activeRig.root.position).add(heroCfg.lookAtOffset);
    this.controls.update();

    // Update props once immediately so Frame 1 is fully populated (including active colliders)
    this.biomeProps.update(
      this.travelZ,
      this.activeRig.root.position.x,
      this.biomeProgress,
      this.waveRadius,
      this.waveDirection,
      0,
      this.fromBiomeVec,
      this.toBiomeVec,
      this.waveProgress,
    );

    // Pre-warm shaders non-blockingly & configure MSAA HDR post-processing Bloom on hardware WebGL
    if (!this.isSoftwareGl) {
      const composerTarget = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.HalfFloatType,
        // HalfFloat MSAA resolve bandwidth is the dominant cost on Retina / touch GPUs
        samples: initialDpr > 1.5 || this.isTouchDevice ? 2 : 4,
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

    if (
      typeof window !== 'undefined' &&
      (import.meta.env.DEV || window.location.search.includes('qa=1'))
    ) {
      (window as unknown as { __OVERLAND_ENGINE__?: BroncoSceneEngine }).__OVERLAND_ENGINE__ =
        this;
    }

    this.emitSnapshot();
    this.lastTimestamp = performance.now();
    if (!this.isSoftwareGl) {
      void this.warmupAndStart();
    } else {
      this.shadersReady = true;
      this.startLoop();
    }
  }

  /**
   * Effective DPR is capped by a crisp ~2K pixel budget: on large Retina / 4K panels a full 2x
   * HalfFloat MSAA + Bloom + volumetric overdraw target saturates integrated GPUs at 120 Hz.
   */
  private getTargetPixelRatio(width: number, height: number): number {
    if (this.isSoftwareGl) return 1;
    const rawDpr = window.devicePixelRatio || 1;
    const maxPixels = this.isTouchDevice ? 1_600_000 : 2_400_000;
    const area = Math.max(1, width * height);
    const areaCapDpr = Math.sqrt(maxPixels / area);
    return THREE.MathUtils.clamp(
      Math.min(rawDpr, this.isTouchDevice ? 1.5 : 1.75, areaCapDpr),
      1,
      2,
    );
  }

  private async warmupAndStart(): Promise<void> {
    // Pre-compile ALL scene shaders (Bronco, Dadao, Mobox, Tailgate, Camp, Desert/Forest/Snow
    // InstancedMeshes, Particles, Atmosphere) with the EXACT runtime light count (NUM_SPOT_LIGHTS = 3)
    // and execute one tiny 16x16 off-screen HalfFloatType render pass so shadow-depth shaders,
    // geometry VBOs/VAOs, and textures upload upfront — eliminating first-swap & first-transfer stalls.
    const dadaoSpotLights = new Set<THREE.Object3D>();
    this.dadaoRig.root.traverse((obj) => {
      if (obj instanceof THREE.SpotLight) {
        dadaoSpotLights.add(obj);
      }
    });

    interface SavedWarmupNode {
      obj: THREE.Object3D;
      visible: boolean;
      frustumCulled: boolean;
      count?: number;
    }

    const savedNodes: SavedWarmupNode[] = [];
    this.scene.traverse((obj) => {
      const entry: SavedWarmupNode = {
        obj,
        visible: obj.visible,
        frustumCulled: obj.frustumCulled,
      };
      if (obj instanceof THREE.InstancedMesh) {
        entry.count = obj.count;
        if (obj.count === 0 && obj.instanceMatrix.count > 0) {
          obj.count = 1;
        }
      }
      savedNodes.push(entry);

      // Keep Dadao's 3 SpotLights hidden during warmup so NUM_SPOT_LIGHTS matches runtime (3)
      obj.visible = !dadaoSpotLights.has(obj);
      obj.frustumCulled = false;
    });

    const warmupRT = new THREE.WebGLRenderTarget(16, 16, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
    });

    try {
      this.renderer.setRenderTarget(warmupRT);
      await this.renderer.compileAsync(this.scene, this.camera);
      if (!this.disposed) {
        // Trigger shadow-depth program compilation + VBO/texture uploads without touching the visible canvas
        this.renderer.render(this.scene, this.camera);

        // Pre-upload alternate tire/rim VBOs/VAOs & materials for both rigs during the off-screen
        // warmup pass so the first runtime wheel/tire swap never stalls on geometry upload.
        const warmupRender = () => {
          this.renderer.render(this.scene, this.camera);
        };
        this.broncoRig.warmupAlternateGeometries?.(warmupRender);
        this.dadaoRig.warmupAlternateGeometries?.(warmupRender);

        // Pre-compile & pre-upload the bloom/output fullscreen passes off-screen (renderToScreen = false)
        // so the first real frame never pays for HalfFloat MSAA resolve + pass shader compilation
        if (this.composer) {
          this.composer.renderToScreen = false;
          this.composer.render();
          this.composer.renderToScreen = true;
        }
      }
    } catch {
      // Fall back cleanly if parallel shader compile rejects on an unusual context
    } finally {
      this.renderer.setRenderTarget(null);
      warmupRT.dispose();

      // Restore exact pre-warmup visibility, frustum culling, and InstancedMesh counts
      for (let i = 0; i < savedNodes.length; i++) {
        const entry = savedNodes[i];
        entry.obj.visible = entry.visible;
        entry.obj.frustumCulled = entry.frustumCulled;
        if (entry.count !== undefined && entry.obj instanceof THREE.InstancedMesh) {
          entry.obj.count = entry.count;
        }
      }
      this.broncoRig.root.visible = this.activeVehicle === 'bronco';
      this.dadaoRig.root.visible = this.activeVehicle === 'dadao';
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
      this.interruptTestDriveToManual();
    } else if (code === 'KeyS' || code === 'ArrowDown') {
      this.keys.backward = true;
      if (this.driveMode === 'manual' && code === 'ArrowDown') e.preventDefault();
      this.interruptTestDriveToManual();
    } else if (code === 'KeyA' || code === 'ArrowLeft') {
      this.keys.left = true;
      if (this.driveMode === 'manual' && code === 'ArrowLeft') e.preventDefault();
      this.interruptTestDriveToManual();
    } else if (code === 'KeyD' || code === 'ArrowRight') {
      this.keys.right = true;
      if (this.driveMode === 'manual' && code === 'ArrowRight') e.preventDefault();
      this.interruptTestDriveToManual();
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

  private applyActiveOpenAir(): void {
    if (this.activeVehicle === 'dadao') {
      if (this.campMode) {
        // Dadao Camp Mode deploys Mobox hard-shell + fold-down tailgate balcony & kitchen drawers
        this.activeRig.setOpenAir(true, true);
      } else {
        this.activeRig.setOpenAir(this.dadaoMobox, this.dadaoTailgateOpen);
      }
    } else {
      // Bronco rooftop tent requires hardtop mounted
      const effectiveRoofOff = this.campMode ? false : this.roofOff;
      this.activeRig.setOpenAir(effectiveRoofOff, this.doorsOff);
    }
  }

  private getNonSnowForestMix(): number {
    const nonSnow = this.currentBiomeVec.x + this.currentBiomeVec.y;
    return nonSnow > 1e-4 ? THREE.MathUtils.clamp(this.currentBiomeVec.y / nonSnow, 0, 1) : 0;
  }

  /**
   * Seamless < 1 ms vehicle rig swap between Ford Bronco and JMC Dadao while preserving
   * world position, yaw, velocity, lights, per-vehicle paint/license plate, and Camp Mode state.
   */
  public setVehicle(id: VehicleRigId): void {
    if (this.activeVehicle === id) return;

    this.runBatched(() => {
      if (this.testDrivePhase !== 'idle') {
        this.cancelTestDrive();
      }

      const prevRig = this.activeRig;
      const nextRig = id === 'dadao' ? this.dadaoRig : this.broncoRig;

      // Hand off sprung-body & wheel motion phase so the new rig continues the exact pose
      nextRig.syncKinematicsState(prevRig.getKinematicsState(_swapKinematics));

      // Preserve exact world transform
      const prevY = prevRig.root.position.y;
      nextRig.root.position.copy(prevRig.root.position);
      nextRig.root.rotation.y = this.broncoYaw;

      // Swap visibility only once warmup is done (during warmup compileAsync manages visibility)
      if (this.shadersReady) {
        prevRig.root.visible = false;
        nextRig.root.visible = true;
      }

      this.activeVehicle = id;
      this.activeRig = nextRig;

      this.camp.setVehicleMeta(nextRig.meta);

      // Sync per-vehicle paint, lighting, open-air, and audio profile onto newly active rig
      // (license plates are pre-baked per vehicle, so a swap uploads ZERO textures)
      nextRig.setPaint(id === 'dadao' ? this.dadaoPaint : this.broncoPaint);
      const { nightFactor } = this.computeTimeFactors();
      nextRig.setLights(this.lightsOn, this.getNonSnowForestMix(), nightFactor, this.weatherMix);
      this.applyActiveOpenAir();
      this.audio.setVehicleProfile(id);

      // Settle the new rig on its own wheelbase footprint, then absorb any ground-height delta
      // into a short damped blend so neither the truck nor the camera ever jumps vertically
      this.vehicleSwapHeightBlend = 0;
      this.positionBronco(
        0.001,
        0,
        this.lastSteerAngle,
        this.lastAccelPitchOffset,
        this.lastIsBraking,
        this.lastIsReversing,
        this.lastDriftYawOffset,
      );
      const heightDelta = prevY - this.activeRig.root.position.y;
      this.vehicleSwapHeightBlend = heightDelta;
      this.activeRig.root.position.y += heightDelta;

      if (this.cameraPreset === 'cockpit') {
        this.cockpitSnapPending = true;
      }
      // Defer the 2D dash canvas redraw off the swap frame
      this.dashBlockTimer = 0.1;
      this.dashDirty = true;
      this.emitSnapshot();
    });
  }

  public setBiome(target: BiomeTarget, immediate = false): void {
    if (immediate) {
      biomeTargetToVec(target, this.fromBiomeVec);
      biomeTargetToVec(target, this.toBiomeVec);
      biomeTargetToVec(target, this.currentBiomeVec);
      this.targetBiome = target;
      this.waveProgress = 1;
      this.waveRadius = 78;
      this.waveIntensity = 0;
      this.isTransferring = false;
      this.waveDirection = target === 'desert' ? -1 : 1;
      this.biomeProgress = target === 'desert' ? 0 : 1;
      this.emitSnapshot();
      return;
    }
    this.triggerTransfer(target);
  }

  public triggerTransfer(explicitTarget?: BiomeTarget): void {
    const nextTarget: BiomeTarget =
      explicitTarget ??
      (this.targetBiome === 'desert'
        ? 'forest'
        : this.targetBiome === 'forest'
          ? 'snow'
          : 'desert');

    this.fromBiomeVec.copy(this.currentBiomeVec);
    biomeTargetToVec(nextTarget, this.toBiomeVec);

    if (this.fromBiomeVec.distanceToSquared(this.toBiomeVec) < 1e-4) {
      this.targetBiome = nextTarget;
      this.waveProgress = 1;
      this.isTransferring = false;
      this.biomeProgress = nextTarget === 'desert' ? 0 : 1;
      this.emitSnapshot();
      return;
    }

    this.targetBiome = nextTarget;
    this.waveProgress = 0;
    this.waveDirection = nextTarget === 'desert' ? -1 : 1;
    this.isTransferring = true;
    // Defer the 2D dash canvas redraw off the transfer-start frame
    this.dashBlockTimer = 0.1;
    this.audio.triggerTransferSweep(nextTarget);
    this.emitSnapshot();
  }

  public setBiomeProgress(progress: number): void {
    const clamped = THREE.MathUtils.clamp(progress, 0, 1);
    if (Math.abs(clamped - this.biomeProgress) > 0.0005) {
      this.waveDirection = clamped >= this.biomeProgress ? 1 : -1;
    }
    this.isTransferring = false;
    this.fromBiomeVec.set(1, 0, 0);
    this.toBiomeVec.set(0, 1, 0);
    this.waveProgress = clamped;
    this.currentBiomeVec.set(1 - clamped, clamped, 0);
    this.biomeProgress = clamped;
    this.targetBiome = clamped >= 0.5 ? 'forest' : 'desert';
    this.emitSnapshot();
  }

  /** Applies a paint finish from the ACTIVE vehicle's authentic palette (per-vehicle memory) */
  public setPaint(paintId: string): void {
    const isDadao = this.activeVehicle === 'dadao';
    const palette = isDadao ? DADAO_PAINTS : BRONCO_PAINTS;
    const found = palette.find((p) => p.id === paintId);
    if (!found) return;
    if (isDadao) {
      this.dadaoPaint = found;
      this.dadaoRig.setPaint(found);
    } else {
      this.broncoPaint = found;
      this.broncoRig.setPaint(found);
    }
    this.emitSnapshot();
  }

  public setCameraPreset(preset: CameraPresetId): void {
    this.runBatched(() => {
      if (preset !== 'chase' && this.testDrivePhase !== 'idle') {
        this.cancelTestDrive();
      }
      const wasCockpit = this.cameraPreset === 'cockpit';
      this.cameraPreset = preset;
      this.userOrbitedPreset = false;

      if (preset === 'cockpit') {
        this.controls.enabled = false;
        this.cameraTransitionActive = false;
        this.cockpitSnapPending = true;
        // Entering the cockpit repaints the 12" screen on the very next frame
        this.dashBlockTimer = 0;
        this.dashUpdateTimer = 0;
        this.dashDirty = true;
      } else {
        if (wasCockpit) {
          this.camera.up.set(0, 1, 0);
        }
        this.controls.enabled = true;
        this.controls.minDistance = preset === 'wheel' ? 1.4 : 4.2;
        this.cameraTransitionActive = true;
      }
      this.emitSnapshot();
    });
  }

  public setCruising(cruising: boolean): void {
    this.runBatched(() => {
      if (!cruising && this.testDrivePhase !== 'idle') {
        this.cancelTestDrive();
      }
      this.isCruising = cruising;
      if (cruising) {
        this.campMode = false;
        this.applyActiveOpenAir();
      } else {
        this.crawlControl = false;
        if (this.driveMode === 'manual') {
          this.driveMode = 'autopilot';
          this.clearDrivingKeys();
        }
        this.testDriveActive = false;
      }
      this.emitSnapshot();
    });
  }

  public setDriveMode(mode: DriveMode): void {
    if (this.driveMode === mode) return;
    this.driveMode = mode;
    if (mode === 'manual') {
      this.campMode = false;
      this.applyActiveOpenAir();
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
    const nextThrottle = THREE.MathUtils.clamp(throttle, -1, 1);
    const nextSteer = THREE.MathUtils.clamp(steer, -1, 1);
    this.virtualInput.throttle = nextThrottle;
    this.virtualInput.steer = nextSteer;
    this.virtualInput.drift = drift;
    if (
      (this.testDrivePhase !== 'idle' || this.testDriveActive) &&
      (nextThrottle !== 0 || nextSteer !== 0 || drift)
    ) {
      this.interruptTestDriveToManual();
    }
  }

  public setGoatMode(mode: GoatModeId): void {
    if (this.goatMode === mode) return;
    this.goatMode = mode;
    this.dashDirty = true;
    this.emitSnapshot();
  }

  /** Sets authentic JMC Dadao 敢探者 ATS 全地形驾驶模式 (Dadao-only) */
  public setDadaoMode(mode: DadaoModeId): void {
    if (this.dadaoMode === mode) return;
    this.dadaoMode = mode;
    this.dashDirty = true;
    this.emitSnapshot();
  }

  /** Toggles JMC Dadao 蠕行模式 (steady low-speed autonomous crawl over dunes & bumps) */
  public setCrawlControl(on: boolean): void {
    if (this.crawlControl === on) return;
    this.crawlControl = on;
    if (on) {
      this.campMode = false;
      this.isCruising = true;
      this.applyActiveOpenAir();
    }
    this.dashDirty = true;
    this.emitSnapshot();
  }

  /** Toggles JMC Dadao 坦克掉头 (ultra-tight low-speed inner-rear-wheel pivot assist) */
  public setTankTurn(on: boolean): void {
    if (this.tankTurn === on) return;
    this.tankTurn = on;
    if (!on) {
      this.tankTurnSteerInput = 0;
    }
    this.dashDirty = true;
    this.emitSnapshot();
  }

  public setCampMode(on: boolean): void {
    if (this.campMode === on) return;
    this.runBatched(() => {
      if (on && this.testDrivePhase !== 'idle') {
        this.cancelTestDrive();
      }
      this.campMode = on;
      if (on) {
        this.isCruising = false;
        this.crawlControl = false;
        this.driveMode = 'autopilot';
        this.clearDrivingKeys();
        // Bronco rooftop tent needs the hardtop roof mounted
        if (this.activeVehicle === 'bronco' && this.roofOff) {
          this.roofOff = false;
        }
        this.testDriveActive = false;
      }
      this.applyActiveOpenAir();
      this.emitSnapshot();
    });
  }

  public triggerHorn(): void {
    this.audio.triggerHorn(this.activeVehicle);
  }

  public setLights(on: boolean): void {
    this.lightsOn = on;
    const { nightFactor } = this.computeTimeFactors();
    const forestMix = this.getNonSnowForestMix();
    this.broncoRig.setLights(on, forestMix, nightFactor, this.weatherMix);
    this.dadaoRig.setLights(on, forestMix, nightFactor, this.weatherMix);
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
    if (this.activeVehicle === 'dadao') {
      // Legacy UI routes the Bronco "roof" toggle to 大道魔盒 until Stage 2 UI lands
      this.setDadaoMobox(off);
      return;
    }
    this.roofOff = off;
    if (off) {
      // Open hardtop forces expedition roof gear off (matches normalizeVehicleConfig invariant)
      this.broncoRoofGear = false;
      this.broncoRig.setFactoryConfig({
        winch: this.broncoWinch,
        roofGear: this.broncoRoofGear,
      });
    }
    if (off && this.campMode) {
      // Pack up Bronco rooftop camp rig cleanly before removing hardtop
      this.campMode = false;
    }
    this.applyActiveOpenAir();
    this.emitSnapshot();
  }

  public setDoorsOff(off: boolean): void {
    if (this.activeVehicle === 'dadao') {
      // Legacy UI routes the Bronco "doors" toggle to the Dadao tailgate balcony
      this.setDadaoTailgateOpen(off);
      return;
    }
    this.doorsOff = off;
    this.applyActiveOpenAir();
    this.emitSnapshot();
  }

  /** Selects the JMC Dadao 敢探者 factory powertrain (蓝焰 MAX 2.5T 柴油 / 2.3T 汽油) */
  public setDadaoPowertrain(pt: DadaoPowertrainId): void {
    if (this.dadaoPowertrain === pt) return;
    this.dadaoPowertrain = pt;
    this.audio.setDadaoPowertrain(pt);
    this.dashDirty = true;
    this.emitSnapshot();
  }

  /** Selects the JMC Dadao K-Man 8-stage nitrogen damper preset (ride height + travel) */
  public setDadaoDamper(damper: DadaoDamperModeId): void {
    if (this.dadaoDamper === damper) return;
    this.dadaoDamper = damper;
    this.dadaoRig.setFactoryConfig({ damper: this.dadaoDamper, snorkel: this.dadaoSnorkel });
    this.emitSnapshot();
  }

  /** Toggles 大道魔盒 modular enclosed bed (false = 原厂龙门架 open bed) */
  public setDadaoMobox(on: boolean): void {
    if (this.dadaoMobox === on) return;
    this.dadaoMobox = on;
    this.applyActiveOpenAir();
    this.emitSnapshot();
  }

  /** Toggles the fold-down tailgate balcony + pull-out drawers + 220V bed power */
  public setDadaoTailgateOpen(open: boolean): void {
    if (this.dadaoTailgateOpen === open) return;
    this.dadaoTailgateOpen = open;
    this.applyActiveOpenAir();
    this.emitSnapshot();
  }

  /** Toggles the factory 高位涉水喉 (900mm wading depth) for comparison */
  public setDadaoSnorkel(on: boolean): void {
    if (this.dadaoSnorkel === on) return;
    this.dadaoSnorkel = on;
    this.dadaoRig.setFactoryConfig({ damper: this.dadaoDamper, snorkel: this.dadaoSnorkel });
    this.emitSnapshot();
  }

  public getRenderMetrics(): {
    calls: number;
    triangles: number;
    geometries: number;
    textures: number;
    programs: number;
    activeVehicle: VehicleRigId;
    goatMode: GoatModeId;
    dadaoMode: DadaoModeId;
    crawlControl: boolean;
    tankTurn: boolean;
    biomeWeights: { desert: number; forest: number; snow: number };
    lastImpact: { kind: string; intensity: number; timestamp: number } | null;
    speedKmh: number;
    manualOffsetX: number;
    travelZ: number;
    yaw: number;
  } {
    return {
      calls: this.lastFrameCalls,
      triangles: this.lastFrameTriangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      programs: this.renderer.info.programs?.length ?? 0,
      activeVehicle: this.activeVehicle,
      goatMode: this.goatMode,
      dadaoMode: this.dadaoMode,
      crawlControl: this.crawlControl,
      tankTurn: this.tankTurn,
      biomeWeights: {
        desert: Number(this.currentBiomeVec.x.toFixed(3)),
        forest: Number(this.currentBiomeVec.y.toFixed(3)),
        snow: Number(this.currentBiomeVec.z.toFixed(3)),
      },
      lastImpact: this.lastImpact,
      speedKmh: this.speedKmh,
      manualOffsetX: Number(this.manualOffsetX.toFixed(3)),
      travelZ: Number(this.travelZ.toFixed(3)),
      yaw: Number(this.broncoYaw.toFixed(3)),
    };
  }

  /** Sets the ACTIVE vehicle's license plate (Bronco & Dadao keep separate pre-baked plates) */
  public setLicensePlate(text: string): void {
    const isDadao = this.activeVehicle === 'dadao';
    const fallback = isDadao ? DEFAULT_DADAO_PLATE : DEFAULT_BRONCO_PLATE;
    const sanitized = sanitizeLicensePlate(text, fallback);
    if (isDadao) {
      this.dadaoLicensePlate = sanitized;
    } else {
      this.broncoLicensePlate = sanitized;
    }
    this.textures.updateVehicleLicensePlate(this.activeVehicle, sanitized);
    this.emitSnapshot();
  }

  /** Returns a normalized snapshot of the active vehicle's full SKU configuration. */
  public getVehicleConfig(): VehicleConfig {
    const isDadao = this.activeVehicle === 'dadao';
    return normalizeVehicleConfig(
      {
        version: VEHICLE_CONFIG_VERSION,
        vehicle: this.activeVehicle,
        paintId: isDadao ? this.dadaoPaint.id : this.broncoPaint.id,
        licensePlate: isDadao ? this.dadaoLicensePlate : this.broncoLicensePlate,
        tireSpec: isDadao ? this.dadaoTireSpec : this.broncoTireSpec,
        rimStyle: isDadao ? this.dadaoRimStyle : this.broncoRimStyle,
        bronco: {
          roofOff: this.roofOff,
          doorsOff: this.doorsOff,
          winch: this.broncoWinch,
          roofGear: this.broncoRoofGear,
        },
        dadao: {
          powertrain: this.dadaoPowertrain,
          damper: this.dadaoDamper,
          mobox: this.dadaoMobox,
          tailgateOpen: this.dadaoTailgateOpen,
          snorkel: this.dadaoSnorkel,
        },
      },
      this.activeVehicle,
    ).config;
  }

  /**
   * Applies a partial or full SKU configuration in a single batched snapshot convergence.
   * Preserves per-vehicle paint/plate memory, shallow-merges vehicle option sections,
   * resolves Camp Mode conflicts, swaps rigs when needed, and snaps the rig immediately
   * when `options.immediate` is set.
   */
  public applyConfig(
    partialOrFull: VehicleConfigInput,
    options?: { immediate?: boolean; biome?: BiomeTarget; timeOfDay?: number },
  ): VehicleConfig {
    let next = this.getVehicleConfig();

    this.runBatched(() => {
      const targetVehicle: VehicleRigId = partialOrFull.vehicle ?? this.activeVehicle;
      const targetPaintId =
        targetVehicle === 'dadao' ? this.dadaoPaint.id : this.broncoPaint.id;
      const targetPlate =
        targetVehicle === 'dadao' ? this.dadaoLicensePlate : this.broncoLicensePlate;
      const targetTireSpec =
        partialOrFull.tireSpec ??
        (targetVehicle === 'dadao' ? this.dadaoTireSpec : this.broncoTireSpec);
      const targetRimStyle =
        partialOrFull.rimStyle ??
        (targetVehicle === 'dadao' ? this.dadaoRimStyle : this.broncoRimStyle);

      const merged: Partial<VehicleConfig> = {
        version: VEHICLE_CONFIG_VERSION,
        vehicle: targetVehicle,
        paintId: partialOrFull.paintId ?? targetPaintId,
        licensePlate: partialOrFull.licensePlate ?? targetPlate,
        tireSpec: targetTireSpec,
        rimStyle: targetRimStyle,
        bronco: {
          roofOff: this.roofOff,
          doorsOff: this.doorsOff,
          winch: this.broncoWinch,
          roofGear: this.broncoRoofGear,
          ...(partialOrFull.bronco ?? {}),
        },
        dadao: {
          powertrain: this.dadaoPowertrain,
          damper: this.dadaoDamper,
          mobox: this.dadaoMobox,
          tailgateOpen: this.dadaoTailgateOpen,
          snorkel: this.dadaoSnorkel,
          ...(partialOrFull.dadao ?? {}),
        },
      };
      next = normalizeVehicleConfig(merged, targetVehicle).config;

      // 1. Update per-vehicle paint & wheel/tire memory and shared option state
      if (next.vehicle === 'dadao') {
        this.dadaoPaint = DADAO_PAINTS.find((p) => p.id === next.paintId) ?? this.dadaoPaint;
        this.dadaoTireSpec = next.tireSpec;
        this.dadaoRimStyle = next.rimStyle;
      } else {
        this.broncoPaint = BRONCO_PAINTS.find((p) => p.id === next.paintId) ?? this.broncoPaint;
        this.broncoTireSpec = next.tireSpec;
        this.broncoRimStyle = next.rimStyle;
      }
      this.roofOff = next.bronco.roofOff;
      this.doorsOff = next.bronco.doorsOff;
      this.broncoWinch = next.bronco.winch;
      this.broncoRoofGear = next.bronco.roofGear;
      this.dadaoPowertrain = next.dadao.powertrain;
      this.dadaoDamper = next.dadao.damper;
      this.dadaoMobox = next.dadao.mobox;
      this.dadaoTailgateOpen = next.dadao.tailgateOpen;
      this.dadaoSnorkel = next.dadao.snorkel;

      // 2. Resolve Camp Mode conflicts (Bronco needs hardtop; Dadao camp needs Mobox + tailgate)
      if (next.vehicle === 'bronco' && next.bronco.roofOff && this.campMode) {
        this.campMode = false;
      }
      if (
        next.vehicle === 'dadao' &&
        (!next.dadao.mobox || !next.dadao.tailgateOpen) &&
        this.campMode
      ) {
        this.campMode = false;
      }

      // 3. Update pre-baked plate texture only when the target vehicle's plate changed
      const prevPlate = next.vehicle === 'dadao' ? this.dadaoLicensePlate : this.broncoLicensePlate;
      if (next.vehicle === 'dadao') {
        this.dadaoLicensePlate = next.licensePlate;
      } else {
        this.broncoLicensePlate = next.licensePlate;
      }
      if (next.licensePlate !== prevPlate) {
        this.textures.updateVehicleLicensePlate(next.vehicle, next.licensePlate);
      }

      // 4. Seamless vehicle swap reuses setVehicle kinematics/camera/camp handoff
      if (next.vehicle !== this.activeVehicle) {
        this.setVehicle(next.vehicle);
      }

      // 5. Dispatch native rig config, camp overrides, and audio profile
      this.activeRig.applyConfig(next, { immediate: options?.immediate });
      if (this.campMode) {
        this.applyActiveOpenAir();
      }
      this.audio.setDadaoPowertrain(this.dadaoPowertrain);

      // 6. Optional biome / time-of-day scene parameters
      if (options?.biome !== undefined) {
        this.setBiome(options.biome, Boolean(options.immediate));
      }
      if (options?.timeOfDay !== undefined) {
        this.setTimeOfDay(options.timeOfDay);
      }

      // Refresh vehicle lighting through the standard path so Bronco roofLightbarSpot
      // tracks roofGear / hardtop changes immediately after config application.
      this.setLights(this.lightsOn);

      // 7. Mark dash & snapshot dirty; runBatched flushes exactly one emitSnapshot on exit
      this.dashDirty = true;
      this.snapshotDirty = true;
    });

    return next;
  }

  public setPhotoMode(active: boolean): void {
    this.runBatched(() => {
      if (active && this.testDrivePhase !== 'idle') {
        this.cancelTestDrive();
      }
      this.photoMode = active;
      if (active) {
        this.cameraFov = Math.round(THREE.MathUtils.clamp(this.camera.fov, 24, 72));
        this.currentViewOffsetX = 0;
        this.currentViewOffsetY = 0;
        this.camera.clearViewOffset();
      } else {
        this.photoFrozen = false;
      }
      this.emitSnapshot();
    });
  }

  public setPhotoFrozen(frozen: boolean): void {
    this.photoFrozen = this.photoMode ? frozen : false;
    this.emitSnapshot();
  }

  /** Registers a pluggable readiness hook for the one-click test drive FSM. */
  public registerDriveReadyHook(hook: DriveReadyHook): () => void {
    this.driveReadyHooks.push(hook);
    return () => {
      const index = this.driveReadyHooks.indexOf(hook);
      if (index >= 0) {
        this.driveReadyHooks.splice(index, 1);
      }
    };
  }

  private registerDefaultDriveReadyHooks(): void {
    this.registerDriveReadyHook({
      id: 'photoExit',
      prepare: () => {
        if (this.photoMode || this.photoFrozen) {
          this.setPhotoMode(false);
        }
      },
      isReady: () => !this.photoMode && !this.photoFrozen,
    });
    this.registerDriveReadyHook({
      id: 'campStow',
      prepare: () => {
        if (this.campMode || this.camp.getDeployProgress() > 0.03) {
          this.setCampMode(false);
        }
      },
      isReady: () => !this.campMode && this.camp.getDeployProgress() <= 0.03,
    });
    this.registerDriveReadyHook({
      id: 'dadaoTailgateStow',
      prepare: () => {
        if (this.activeVehicle === 'dadao' && this.dadaoTailgateOpen) {
          this.applyConfig({ dadao: { tailgateOpen: false } });
        }
      },
      isReady: () =>
        this.activeVehicle !== 'dadao' ||
        (this.dadaoRig.getDriveReadyProgress?.() ?? 1) >= 0.97,
    });
  }

  private allDriveReadyHooksReady(): boolean {
    for (let i = 0; i < this.driveReadyHooks.length; i++) {
      if (!this.driveReadyHooks[i].isReady()) return false;
    }
    return true;
  }

  /** Starts the one-click test drive flow: stow deployables, blend to chase, launch cruise. */
  public startTestDrive(): void {
    if (this.testDrivePhase !== 'idle') return;
    this.runBatched(() => {
      for (let i = 0; i < this.driveReadyHooks.length; i++) {
        this.driveReadyHooks[i].prepare();
      }
      if (this.allDriveReadyHooksReady()) {
        this.beginTestDriveCameraBlend();
      } else {
        this.testDrivePhase = 'preparing';
        this.testDriveElapsed = 0;
        this.snapshotDirty = true;
      }
    });
  }

  /** Cancels any in-flight test drive launch and returns viewMode to showcase. */
  public cancelTestDrive(): void {
    const changed =
      this.testDrivePhase !== 'idle' ||
      this.testDriveActive ||
      this.testDriveElapsed !== 0;
    this.testDrivePhase = 'idle';
    this.testDriveElapsed = 0;
    this.testDriveActive = false;
    if (changed) {
      this.emitSnapshot();
    }
  }

  private beginTestDriveCameraBlend(): void {
    this.runBatched(() => {
      this.testDrivePhase = 'camera-blend';
      this.testDriveElapsed = 0;
      this.testDriveActive = true;

      const skipBlendWait =
        !this.userOrbitedPreset &&
        (this.cameraPreset === 'chase' || this.cameraPreset === 'cockpit');

      if (this.cameraPreset !== 'chase' || this.userOrbitedPreset) {
        this.setCameraPreset('chase');
      }

      this.setCruising(true);

      if (this.audioEnabled) {
        this.audio.triggerEngineLaunch(this.activeVehicle, this.dadaoPowertrain);
      }

      if (skipBlendWait) {
        this.testDrivePhase = 'idle';
        this.testDriveElapsed = 0;
      }
      this.snapshotDirty = true;
    });
  }

  private interruptTestDriveToManual(): void {
    if (this.testDrivePhase === 'idle' && !this.testDriveActive) return;
    this.testDrivePhase = 'idle';
    this.testDriveElapsed = 0;
    this.testDriveActive = false;
    if (this.driveMode !== 'manual') {
      this.setDriveMode('manual');
    } else {
      this.emitSnapshot();
    }
  }

  private deriveViewMode(): SceneViewMode {
    if (this.testDrivePhase !== 'idle') return 'test-drive-preparing';
    if (this.testDriveActive && (this.isCruising || this.driveMode === 'manual')) {
      return 'test-drive';
    }
    return 'showcase';
  }

  public setCameraFov(fov: number): void {
    const clamped = THREE.MathUtils.clamp(fov, 24, 72);
    this.cameraFov = clamped;
    this.camera.fov = clamped;
    this.camera.updateProjectionMatrix();
    this.emitSnapshot();
  }

  /**
   * Smoothly shifts the 3D view frustum so the vehicle centers in the open canvas area
   * left of a right-side dock (rightPx) and above a bottom sheet (bottomPx).
   */
  public setViewportSafeInset(rightPx: number, bottomPx = 0): void {
    const safeRight = Number.isFinite(rightPx) ? Math.max(0, rightPx) : 0;
    const safeBottom = Number.isFinite(bottomPx) ? Math.max(0, bottomPx) : 0;
    const w = Math.max(1, this.viewportWidth);
    const h = Math.max(1, this.viewportHeight);
    this.targetViewOffsetX = THREE.MathUtils.clamp(safeRight * 0.5, 0, w * 0.32);
    this.targetViewOffsetY = THREE.MathUtils.clamp(safeBottom * 0.45, 0, h * 0.30);
  }

  public captureScreenshot(aspect: PhotoAspect = 'full'): void {
    if (this.disposed) return;

    const hadViewOffset = this.camera.view?.enabled === true;
    if (hadViewOffset) {
      this.camera.clearViewOffset();
    }
    let outCanvas: HTMLCanvasElement | null = null;
    let filename = '';
    try {
      // Render and copy out of the WebGL drawing buffer inside this same task: the renderer keeps
      // preserveDrawingBuffer=false, so the buffer is cleared as soon as the browser composites and
      // any later readback (rAF, toBlob callback) would capture a blank frame.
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

      const canvas = document.createElement('canvas');
      canvas.width = cropW;
      canvas.height = cropH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(src, sx, sy, cropW, cropH, 0, 0, cropW, cropH);

      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const aspectSlug = aspect === 'full' ? 'full' : aspect.replace(':', 'x');
      filename = `${this.activeVehicle}-overland-${aspectSlug}-${stamp}.png`;
      outCanvas = canvas;
    } finally {
      if (hadViewOffset) {
        const w = Math.max(1, this.viewportWidth);
        const h = Math.max(1, this.viewportHeight);
        this.camera.setViewOffset(w, h, this.currentViewOffsetX, this.currentViewOffsetY, w, h);
        this.renderFrame();
      }
    }
    if (outCanvas) {
      this.triggerSyncPngDownload(outCanvas, filename);
    }
  }

  /**
   * Renders a synchronous 1600x900 share config card and downloads it as PNG.
   * Kept fully synchronous with captureScreenshot: renderFrame -> drawImage ->
   * card draw -> toDataURL -> Blob URL -> programmatic click inside the same task.
   */
  public captureConfigCard(payload: ConfigCardPayload): boolean {
    if (this.disposed) return false;

    const hadViewOffset = this.camera.view?.enabled === true;
    if (hadViewOffset) {
      this.camera.clearViewOffset();
    }
    let outCanvas: HTMLCanvasElement | null = null;
    let filename = '';
    try {
      this.renderFrame();

      const src = this.renderer.domElement;
      if (src.width <= 0 || src.height <= 0) return false;

      const canvas = document.createElement('canvas');
      canvas.width = CONFIG_CARD_WIDTH;
      canvas.height = CONFIG_CARD_HEIGHT;
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;

      renderConfigCardOnCanvas(ctx, src, CONFIG_CARD_WIDTH, CONFIG_CARD_HEIGHT, payload);

      const activePaintId =
        this.activeVehicle === 'dadao' ? this.dadaoPaint.id : this.broncoPaint.id;
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      filename = `${this.activeVehicle}-config-card-${activePaintId}-${stamp}.png`;
      outCanvas = canvas;
    } finally {
      if (hadViewOffset) {
        const w = Math.max(1, this.viewportWidth);
        const h = Math.max(1, this.viewportHeight);
        this.camera.setViewOffset(w, h, this.currentViewOffsetX, this.currentViewOffsetY, w, h);
        this.renderFrame();
      }
    }
    return outCanvas !== null && this.triggerSyncPngDownload(outCanvas, filename);
  }

  private triggerSyncPngDownload(canvas: HTMLCanvasElement, filename: string): boolean {
    // Encode and click synchronously so the whole chain stays inside the capture click's user
    // activation: deferred encoding callbacks can outlive the gesture and Safari then drops the download.
    let dataUrl: string;
    try {
      dataUrl = canvas.toDataURL('image/png');
    } catch {
      return false;
    }
    let href = dataUrl;
    let revoke = false;
    try {
      href = URL.createObjectURL(pngBlobFromDataUrl(dataUrl));
      revoke = true;
    } catch {
      // Blob URL unavailable — download the data URL directly
    }

    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    if (revoke) {
      window.setTimeout(() => URL.revokeObjectURL(href), 10000);
    }
    return true;
  }

  private runBatched(fn: () => void): void {
    this.snapshotBatchDepth += 1;
    try {
      fn();
    } finally {
      this.snapshotBatchDepth -= 1;
      if (this.snapshotBatchDepth === 0 && this.snapshotDirty) {
        this.snapshotDirty = false;
        this.emitSnapshot();
      }
    }
  }

  private emitSnapshot(): void {
    if (this.snapshotBatchDepth > 0) {
      this.snapshotDirty = true;
      return;
    }
    this.snapshotThrottleTimer = 0;
    this.telemetryTimer = 0;
    this.lastEmittedSpeed = this.speedKmh;
    this.lastEmittedPitch = this.pitchDeg;
    this.lastEmittedRoll = this.rollDeg;
    const config = this.getVehicleConfig();
    const isDadao = config.vehicle === 'dadao';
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
      paintId: config.paintId,
      cameraPreset: this.cameraPreset,
      viewMode: this.deriveViewMode(),
      testDrivePhase: this.testDrivePhase,
      audioEnabled: this.audioEnabled,
      timeOfDay: this.timeOfDay,
      // Legacy open-air mirror so pre-Stage-2 UI keeps showing the active vehicle's state
      roofOff: isDadao ? config.dadao.mobox : config.bronco.roofOff,
      doorsOff: isDadao ? config.dadao.tailgateOpen : config.bronco.doorsOff,
      licensePlate: config.licensePlate,
      photoMode: this.photoMode,
      photoFrozen: this.photoFrozen,
      cameraFov: this.cameraFov,
      speedKmh: this.speedKmh,
      pitchDeg: this.pitchDeg,
      rollDeg: this.rollDeg,
      activeVehicle: config.vehicle,
      dadaoMode: this.dadaoMode,
      crawlControl: this.crawlControl,
      tankTurn: this.tankTurn,
      biomeWeights: {
        desert: this.currentBiomeVec.x,
        forest: this.currentBiomeVec.y,
        snow: this.currentBiomeVec.z,
      },
      lastImpact: this.lastImpact,
      dadaoPowertrain: config.dadao.powertrain,
      dadaoDamper: config.dadao.damper,
      dadaoMobox: config.dadao.mobox,
      dadaoTailgateOpen: config.dadao.tailgateOpen,
      dadaoSnorkel: config.dadao.snorkel,
      broncoPaintId: this.broncoPaint.id,
      dadaoPaintId: this.dadaoPaint.id,
      config,
    });
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const dpr = this.getTargetPixelRatio(width, height);
    this.viewportWidth = width;
    this.viewportHeight = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const maxViewOffsetX = w * 0.32;
    const maxViewOffsetY = h * 0.30;
    this.targetViewOffsetX = THREE.MathUtils.clamp(this.targetViewOffsetX, 0, maxViewOffsetX);
    this.targetViewOffsetY = THREE.MathUtils.clamp(this.targetViewOffsetY, 0, maxViewOffsetY);
    this.currentViewOffsetX = THREE.MathUtils.clamp(this.currentViewOffsetX, 0, maxViewOffsetX);
    this.currentViewOffsetY = THREE.MathUtils.clamp(this.currentViewOffsetY, 0, maxViewOffsetY);
    if (this.camera.view?.enabled === true) {
      this.camera.setViewOffset(w, h, this.currentViewOffsetX, this.currentViewOffsetY, w, h);
    }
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
    getLocalBiomeWeights(
      localX,
      localZ,
      centerX,
      this.fromBiomeVec,
      this.toBiomeVec,
      this.waveProgress,
      this.waveRadius,
      _sampleWeights,
    );
    return getTerrainHeight(localX, localZ, this.travelZ, _sampleWeights.y, _sampleWeights);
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

    // Adapt 4-wheel terrain sampling footprint dynamically to the active vehicle rig
    const meta = this.activeRig.meta;
    const cosY = Math.cos(this.broncoYaw);
    const sinY = Math.sin(this.broncoYaw);
    const halfTrack = meta.halfTrack;
    const wheelbase = meta.wheelbase;
    const frontZ = -wheelbase * 0.52;
    const rearZ = wheelbase * 0.48;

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

    // vehicleSwapHeightBlend absorbs the wheelbase ground-height delta right after a vehicle swap
    this.activeRig.root.position.set(broncoX, hGround + this.vehicleSwapHeightBlend, 0);
    this.activeRig.root.rotation.y = this.broncoYaw;

    this.lastSteerAngle = steerAngle;
    this.lastAccelPitchOffset = accelPitchOffset;
    this.lastIsBraking = isBraking;
    this.lastIsReversing = isReversing;
    this.lastDriftYawOffset = driftYawOffset;

    const hFront = (hFL + hFR) * 0.5;
    const hRear = (hRL + hRR) * 0.5;
    const hLeft = (hFL + hRL) * 0.5;
    const hRight = (hFR + hRR) * 0.5;

    // Positive X rotation lifts front (-Z) upward; positive Z rotation lifts right (+X) upward
    const roadPitch = Math.atan2(hFront - hRear, wheelbase);
    const roadRoll = Math.atan2(hRight - hLeft, halfTrack * 2);

    if (this.activeVehicle === 'dadao') {
      this.dadaoRig.setAtsState(
        this.dadaoMode,
        this.crawlControl,
        this.tankTurn,
        this.tankTurnSteerInput,
      );
    }

    const activeCompatMode: GoatModeId =
      this.activeVehicle === 'dadao'
        ? this.crawlControl
          ? 'rock'
          : DADAO_MODE_MAP[this.dadaoMode].compatGoatMode
        : this.goatMode;

    this.activeRig.updateKinematics(
      dt,
      this.currentSpeed,
      steerAngle,
      roadRoll + this.impactRollShock,
      roadPitch,
      waveBump,
      activeCompatMode,
      accelPitchOffset + this.impactPitchShock,
      isBraking,
      isReversing,
      driftYawOffset,
    );

    const sprung = this.activeRig.getSprungPitchRoll();
    this.pitchDeg = Math.round(THREE.MathUtils.radToDeg(sprung.pitchRad));
    this.rollDeg = Math.round(THREE.MathUtils.radToDeg(sprung.rollRad));
    this.speedKmh = Math.round(Math.abs(this.currentSpeed) * 3.6);
  }

  /**
   * Computes a gentle Autopilot steering avoidance bias around nearby solid obstacles ahead
   * so returning from manual off-trail excursions or cruising near rocks stays smooth.
   */
  private computeAutopilotAvoidance(broncoX: number): number {
    const meta = this.activeRig.meta;
    const count = this.biomeProps.queryNearbyColliders(broncoX, -4.4, 8.2, this.colliderQueryOut);
    if (count === 0) return 0;

    let steerPush = 0;
    for (let i = 0; i < count; i++) {
      const c = this.colliderQueryOut[i];
      if (c.kind === 'brush') continue;
      // Only steer around obstacles ahead of the vehicle
      if (c.z > 0.9 || c.z < -12.5) continue;

      const clearance = meta.halfWidth + c.radius + 1.35;
      const dx = broncoX - c.x;
      const absDx = Math.abs(dx);
      if (absDx >= clearance) continue;

      const latUrgency = 1 - absDx / clearance;
      const distUrgency = 1 - Math.max(0, -c.z) / 12.5;
      // Push away from obstacle; if dead center, bias toward trail centerline
      const sideSign = absDx > 0.08 ? Math.sign(dx) : this.manualOffsetX > 0 ? -1 : 1;
      steerPush += sideSign * latUrgency * (0.45 + 0.55 * distUrgency);
    }

    return THREE.MathUtils.clamp(steerPush, -1.0, 1.0);
  }

  /**
   * Environment Contact Physics & Impulse Solver (OBB vehicle footprint vs wrapped prop circles).
   * Handles solid obstacle push-out, bounce/damping, off-center yaw deflection, chassis shock,
   * camera trauma, collision VFX bursts, procedural impact audio, and soft brush rustling.
   */
  private solveEnvironmentCollisions(simDt: number): void {
    const meta = this.activeRig.meta;
    const halfW = meta.halfWidth;
    const halfL = meta.halfLength;
    const searchR = Math.hypot(halfW, halfL) + 1.2;

    let worldX = getTrailCenterX(-this.travelZ) + this.manualOffsetX;
    const count = this.biomeProps.queryNearbyColliders(worldX, 0, searchR, this.colliderQueryOut);
    if (count === 0) return;

    const cosY = Math.cos(this.broncoYaw);
    const sinY = Math.sin(this.broncoYaw);
    // Vehicle basis: Right = (+cosY, -sinY), Forward = (-sinY, -cosY)
    const rightX = cosY;
    const rightZ = -sinY;
    const fwdX = -sinY;
    const fwdZ = -cosY;

    let solidHitHappened = false;

    for (let i = 0; i < count; i++) {
      const c = this.colliderQueryOut[i];
      const rx = c.x - worldX;
      const rz = c.z;

      const localRight = rx * rightX + rz * rightZ;
      const localFwd = rx * fwdX + rz * fwdZ;

      const clampedR = THREE.MathUtils.clamp(localRight, -halfW, halfW);
      const clampedF = THREE.MathUtils.clamp(localFwd, -halfL, halfL);

      const diffR = localRight - clampedR;
      const diffF = localFwd - clampedF;
      const distSq = diffR * diffR + diffF * diffF;

      if (distSq >= c.radius * c.radius) continue;

      if (c.kind === 'brush') {
        // Soft flora / snowdrift: rustle audio + leaf/powder puff without stopping the vehicle
        const absSpd = Math.abs(this.currentSpeed);
        if (absSpd > 0.35) {
          this.currentSpeed *= Math.max(0.85, 1 - 0.18 * simDt);
        }
        if (absSpd > 0.65 && this.elapsed - this.lastBrushFxTime > 0.24) {
          this.lastBrushFxTime = this.elapsed;
          const brushIntensity = THREE.MathUtils.clamp(absSpd / 14, 0.25, 0.92);
          const groundY = this.sampleHeightAtLocal(c.x, c.z, worldX);
          _impactPos.set(c.x, groundY + 0.35, c.z);
          const brushVfxKind =
            this.currentBiomeVec.z > 0.5
              ? 'snow'
              : this.currentBiomeVec.y > 0.5
                ? 'fern'
                : 'agave';
          this.particles.emitCollisionBurst(_impactPos, brushVfxKind, brushIntensity * 0.65);
          this.audio.triggerCollision('brush', brushIntensity);
        }
        continue;
      }

      // Solid obstacle (rock, tree, cactus, mesa)
      let nLocalR: number;
      let nLocalF: number;
      let penetration: number;

      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        penetration = c.radius - dist;
        // Normal points from obstacle center toward vehicle (push-out direction)
        nLocalR = -diffR / dist;
        nLocalF = -diffF / dist;
      } else {
        const len = Math.hypot(localRight, localFwd);
        if (len > 1e-5) {
          nLocalR = -localRight / len;
          nLocalF = -localFwd / len;
        } else {
          nLocalR = localRight >= 0 ? -1 : 1;
          nLocalF = 0;
        }
        penetration = c.radius + 0.12;
      }

      const nWorldX = nLocalR * rightX + nLocalF * fwdX;
      const nWorldZ = nLocalR * rightZ + nLocalF * fwdZ;

      // 1. Radial push-out (localZ stays 0 on vehicle; worldZ change maps to -travelZ)
      const pushDist = penetration + 0.03;
      worldX += nWorldX * pushDist;
      this.travelZ -= nWorldZ * pushDist;
      this.manualOffsetX = THREE.MathUtils.clamp(
        worldX - getTrailCenterX(-this.travelZ),
        -22,
        22,
      );

      // 2. Approach velocity & bounce / glancing speed damping
      const velInto = -this.currentSpeed * nLocalF;
      const absSpeed = Math.abs(this.currentSpeed);
      const impactSpeed = Math.max(Math.max(0, velInto), absSpeed * 0.38);
      const headOn = Math.abs(nLocalF);

      if (velInto > 0.12) {
        if (headOn > 0.52) {
          // Crisp spring recoil bounce on solid frontal / rear contact
          const bounceMag = Math.min(2.8, Math.max(0.45, absSpeed * 0.28));
          this.currentSpeed = -Math.sign(this.currentSpeed || 1) * bounceMag;
        } else {
          // Glancing side scrape scrubs momentum while letting the truck deflect past
          this.currentSpeed *= Math.max(0.45, 1 - 0.42 * headOn - 0.12);
        }
      } else {
        this.currentSpeed *= 0.86;
      }

      // 3. Off-center yaw deflection from lateral bumper lever arm
      const leverNorm = Math.abs(clampedR) / Math.max(0.1, halfW);
      const deflectDir = Math.abs(nLocalR) > 0.05 ? Math.sign(nLocalR) : -Math.sign(clampedR || 1);
      const yawImpulse =
        deflectDir *
        THREE.MathUtils.clamp((0.05 + impactSpeed * 0.018) * (0.35 + leverNorm * 0.85), 0.02, 0.26);
      this.broncoYaw = THREE.MathUtils.clamp(this.broncoYaw + yawImpulse, -0.95, 0.95);

      // 4. Chassis pitch/roll shock + brief camera trauma + VFX/Audio/Snapshot
      const intensity = THREE.MathUtils.clamp(impactSpeed / 11.5, 0.25, 1.5);
      this.impactPitchVel += nLocalF * intensity * 1.45;
      this.impactRollVel += nLocalR * intensity * 1.65;
      this.cameraTrauma = Math.min(1.0, this.cameraTrauma + 0.24 + intensity * 0.42);

      if (!solidHitHappened && this.elapsed - this.lastSolidImpactTime > 0.14) {
        solidHitHappened = true;
        this.lastSolidImpactTime = this.elapsed;

        const contactX = worldX + clampedR * rightX + clampedF * fwdX;
        const contactZ = clampedR * rightZ + clampedF * fwdZ;
        const contactY = this.sampleHeightAtLocal(contactX, contactZ, worldX) + 0.55;
        _impactPos.set(contactX, contactY, contactZ);

        this.particles.emitCollisionBurst(_impactPos, c.kind, intensity);
        this.audio.triggerCollision(c.kind, intensity);
        this.lastImpact = {
          kind: c.kind,
          intensity: Number(intensity.toFixed(2)),
          timestamp: Date.now(),
        };
        this.emitSnapshot();
      }
    }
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
    dt: number,
  ): void {
    const b = this.getNonSnowForestMix();
    const snow = this.currentBiomeVec.z;

    // Smoothly transition key directional light from sun arc to high silver-blue moonlight at night
    _keyLightDir.copy(_sunDir);
    _keyLightDir.y = Math.max(_keyLightDir.y, 4.5);
    _keyLightDir.lerp(_moonLightDir, nightFactor);

    this.sunLight.position.copy(this.activeRig.root.position).add(_keyLightDir);
    this.sunLight.target.position.copy(this.activeRig.root.position);
    this.sunLight.color
      .copy(_desertSunColor)
      .lerp(_forestSunColor, b)
      .lerp(_snowSunColor, snow)
      .lerp(_sunsetSunColor, sunsetFactor * (0.85 - snow * 0.15))
      .lerp(_nightMoonColor, nightFactor);

    const daySunIntensity = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(2.25, 1.92, b),
      2.05,
      snow,
    );
    const sunsetAdjusted = THREE.MathUtils.lerp(daySunIntensity, 1.62, sunsetFactor * 0.85);
    const nightAdjusted = THREE.MathUtils.lerp(sunsetAdjusted, 0.44 + snow * 0.08, nightFactor);
    this.sunLight.intensity =
      nightAdjusted * THREE.MathUtils.lerp(canopyDappleLight, 1.0, nightFactor);

    this.hemiLight.color
      .copy(_desertSkyHemi)
      .lerp(_forestSkyHemi, b)
      .lerp(_snowSkyHemi, snow)
      .lerp(_sunsetSkyHemi, sunsetFactor * 0.78)
      .lerp(_nightSkyHemi, nightFactor);
    this.hemiLight.groundColor
      .copy(_desertGroundHemi)
      .lerp(_forestGroundHemi, b)
      .lerp(_snowGroundHemi, snow)
      .lerp(_sunsetGroundHemi, sunsetFactor * 0.72)
      .lerp(_nightGroundHemi, nightFactor);
    this.hemiLight.intensity = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.86, 0.90, b), 0.96, snow),
      0.34 + snow * 0.06,
      nightFactor,
    );

    this.rimLight.color
      .copy(_desertRimColor)
      .lerp(_forestRimColor, b)
      .lerp(_snowRimColor, snow)
      .lerp(_sunsetRimColor, sunsetFactor * 0.82)
      .lerp(_nightRimColor, nightFactor);
    this.rimLight.intensity = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.68, 0.56, b), 0.72, snow),
      0.34 + snow * 0.06,
      nightFactor,
    );

    // 3-preset PMREM environment switching with hysteresis (zero runtime GPU re-bake)
    const prevEnvPreset = this.envIblPreset;
    const nightThreshold = prevEnvPreset === 'night' ? 0.48 : 0.58;
    const sunsetThreshold = prevEnvPreset === 'sunset' ? 0.25 : 0.35;
    let nextEnvPreset: EnvIblPreset = 'day';
    if (nightFactor > nightThreshold) {
      nextEnvPreset = 'night';
    } else if (sunsetFactor > sunsetThreshold) {
      nextEnvPreset = 'sunset';
    }
    if (nextEnvPreset !== prevEnvPreset) {
      this.envIblPreset = nextEnvPreset;
      this.scene.environment = this.envIbl.getTexture(nextEnvPreset);
    }

    // Dynamic sun-azimuth specular band linkage across the 24h slider (zero-GC scalar damping)
    const targetEnvRotation = Math.atan2(_sunDir.x, _sunDir.z);
    const currentEnvRotation = this.scene.environmentRotation.y;
    const envRotationDelta = Math.atan2(
      Math.sin(targetEnvRotation - currentEnvRotation),
      Math.cos(targetEnvRotation - currentEnvRotation),
    );
    this.scene.environmentRotation.y =
      currentEnvRotation + envRotationDelta * (1 - Math.exp(-3.2 * dt));

    // Calibrated outdoor IBL reflection intensity across Day (~1.0), Sunset (~0.88), and Night (~0.38)
    const dayEnvIntensity = THREE.MathUtils.lerp(THREE.MathUtils.lerp(1.04, 0.98, b), 1.0, snow);
    const sunsetEnvIntensity = THREE.MathUtils.lerp(dayEnvIntensity, 0.88, sunsetFactor);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(sunsetEnvIntensity, 0.38, nightFactor);

    // Horizon-matched FogExp2 modulated smoothly for Desert, Forest, Alpine Snow, golden hour & night
    _tmpSunsetFog.copy(_sunsetDesertFog).lerp(_sunsetForestFog, b).lerp(_sunsetSnowFog, snow);
    _tmpNightFog.copy(_nightDesertFog).lerp(_nightForestFog, b).lerp(_nightSnowFog, snow);
    this.fog.color
      .copy(_desertFogColor)
      .lerp(_forestFogColor, b)
      .lerp(_snowFogColor, snow)
      .lerp(_tmpSunsetFog, sunsetFactor * 0.88)
      .lerp(_tmpNightFog, nightFactor);

    const baseFog = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.0112, 0.014, b), 0.0132, snow);
    const weatherFogBoost =
      THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.0022, 0.0062, b), 0.0052, snow) *
      this.weatherMix;
    this.fog.density = baseFog + weatherFogBoost + nightFactor * 0.0022;
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.fog.color);
    }

    // Exposure adjusts smoothly across day, snow albedo, golden hour, and night without clipping clearcoat
    this.renderer.toneMappingExposure =
      THREE.MathUtils.lerp(1.01 - snow * 0.05, 0.92, nightFactor) +
      sunsetFactor * 0.04 +
      sunGlareFactor * 0.07;

    // Tasteful HDR bloom: high threshold in daylight/snow (keeps sand, snow & clearcoat crisp),
    // warmer/richer glow at night for headlights, lightbar, camp lantern & campfire
    if (this.bloomPass) {
      this.bloomPass.threshold = THREE.MathUtils.lerp(1.35 + snow * 0.08, 0.92, nightFactor);
      this.bloomPass.strength = THREE.MathUtils.lerp(0.15, 0.48, nightFactor);
    }

    // Update sky dome & active vehicle headlights / roof LED lightbar
    this.skyDome.update(b, _sunDir, this.weatherMix, nightFactor, sunsetFactor, this.elapsed, snow);
    this.activeRig.setLights(this.lightsOn, b, nightFactor, this.weatherMix);
  }

  private updateCamera(dt: number, dx: number, dy: number): void {
    // Remove previous frame's ephemeral impact camera shake so OrbitControls never drifts
    this.camera.position.sub(_shakeOffset);
    _shakeOffset.set(0, 0, 0);

    // Adapt cockpit & wheel local camera mounts dynamically from activeRig.meta
    const meta = this.activeRig.meta;
    _cockpitEyeLocal.set(meta.cockpitOffset.x, meta.cockpitOffset.y, meta.cockpitOffset.z);
    _cockpitLookLocal.set(
      meta.cockpitOffset.x + 0.19,
      meta.cockpitOffset.y - 0.22,
      meta.cockpitOffset.z - 9.74,
    );
    const frontAxleZ = -meta.wheelbase * 0.52;
    _wheelCamLocal.set(-(meta.halfWidth + 1.05), 0.64, frontAxleZ + 1.14);
    _wheelLookLocal.set(-(meta.halfTrack - 0.17), 0.58, frontAxleZ - 0.06);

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

    // Smooth viewport safe-area view offset (photo mode & cockpit stay optically centered)
    const viewTargetX =
      this.photoMode || this.cameraPreset === 'cockpit' ? 0 : this.targetViewOffsetX;
    const viewTargetY =
      this.photoMode || this.cameraPreset === 'cockpit' ? 0 : this.targetViewOffsetY;
    this.currentViewOffsetX = THREE.MathUtils.damp(this.currentViewOffsetX, viewTargetX, 8.5, dt);
    this.currentViewOffsetY = THREE.MathUtils.damp(this.currentViewOffsetY, viewTargetY, 8.5, dt);
    if (Math.hypot(this.currentViewOffsetX, this.currentViewOffsetY) > 0.25) {
      const view = this.camera.view;
      if (
        view === null ||
        view.enabled !== true ||
        Math.abs(this.currentViewOffsetX - view.offsetX) > 0.05 ||
        Math.abs(this.currentViewOffsetY - view.offsetY) > 0.05
      ) {
        const w = Math.max(1, this.viewportWidth);
        const h = Math.max(1, this.viewportHeight);
        this.camera.setViewOffset(w, h, this.currentViewOffsetX, this.currentViewOffsetY, w, h);
      }
    } else if (this.camera.view?.enabled) {
      this.camera.clearViewOffset();
    }

    const applyImpactShake = () => {
      if (this.cameraTrauma > 0.005) {
        const amp = this.cameraTrauma * this.cameraTrauma * 0.16;
        const t = this.elapsed * 42;
        _shakeOffset.set(
          Math.sin(t * 1.13) * amp,
          Math.cos(t * 1.57 + 0.8) * amp * 0.72,
          Math.sin(t * 0.89 + 2.1) * amp * 0.65,
        );
        this.camera.position.add(_shakeOffset);
      }
    };

    if (this.cameraPreset === 'cockpit') {
      // Only Cockpit POV needs fresh sprung cabin matrixWorld before computing camera mount
      this.activeRig.bodyGroup.updateWorldMatrix(true, false);
      _targetCamPos.copy(_cockpitEyeLocal).applyMatrix4(this.activeRig.bodyGroup.matrixWorld);
      _targetLookAt.copy(_cockpitLookLocal).applyMatrix4(this.activeRig.bodyGroup.matrixWorld);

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
      const sprung = this.activeRig.getSprungPitchRoll();
      _cockpitUp.set(0, 1, 0).applyAxisAngle(_zAxis, sprung.rollRad * 0.42);
      _cockpitUp.applyAxisAngle(_yAxis, this.broncoYaw);
      this.camera.up.lerp(_cockpitUp, 1 - Math.exp(-10 * dt)).normalize();
      applyImpactShake();
      this.camera.lookAt(this.controls.target);
      return;
    }

    // External camera modes keep user orbit relative to vehicle motion
    this.camera.position.x += dx;
    this.camera.position.y += dy;
    this.controls.target.x += dx;
    this.controls.target.y += dy;

    if (this.cameraPreset === 'wheel' && !this.userOrbitedPreset) {
      // Lock cleanly to front-left wheel & suspension in vehicle root yaw frame
      _rotatedOffset.copy(_wheelCamLocal).applyAxisAngle(_yAxis, this.broncoYaw);
      _rotatedLook.copy(_wheelLookLocal).applyAxisAngle(_yAxis, this.broncoYaw);
      _targetCamPos.copy(this.activeRig.root.position).add(_rotatedOffset);
      _targetLookAt.copy(this.activeRig.root.position).add(_rotatedLook);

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
      _targetCamPos.copy(this.activeRig.root.position).add(_rotatedOffset);
      _targetLookAt.copy(this.activeRig.root.position).add(_rotatedLook);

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
          ? { offset: _wheelCamLocal, lookAtOffset: _wheelLookLocal }
          : PRESET_TRANSFORMS[this.cameraPreset];
      _targetCamPos.copy(this.activeRig.root.position).add(cfg.offset);
      _targetLookAt.copy(this.activeRig.root.position).add(cfg.lookAtOffset);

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
    applyImpactShake();
  }

  private step(dt: number): void {
    const isFrozen = this.photoMode && this.photoFrozen;
    const simDt = isFrozen ? 0 : dt;
    this.elapsed += simDt;

    // 0. Deterministic one-click test drive FSM (driven purely by simDt, zero timers/allocs)
    if (this.testDrivePhase === 'preparing') {
      this.testDriveElapsed += simDt;
      if (this.allDriveReadyHooksReady() || this.testDriveElapsed >= 1.5) {
        this.beginTestDriveCameraBlend();
      }
    } else if (this.testDrivePhase === 'camera-blend') {
      this.testDriveElapsed += simDt;
      if (!this.cameraTransitionActive || this.testDriveElapsed >= 1.2) {
        this.testDrivePhase = 'idle';
        this.testDriveElapsed = 0;
        this.emitSnapshot();
      }
    }

    // 1. Advance 3-biome radial transfer if active (smooth cinematic ~3.3s radial wave sweep)
    if (this.isTransferring && simDt > 0) {
      const rate = 0.3;
      this.waveProgress = THREE.MathUtils.clamp(this.waveProgress + rate * simDt, 0, 1);
      const smoothW = this.waveProgress * this.waveProgress * (3 - 2 * this.waveProgress);
      this.currentBiomeVec.lerpVectors(this.fromBiomeVec, this.toBiomeVec, smoothW);
      this.biomeProgress = THREE.MathUtils.clamp(1 - this.currentBiomeVec.x, 0, 1);

      if (this.waveProgress >= 0.999) {
        this.waveProgress = 1;
        this.fromBiomeVec.copy(this.toBiomeVec);
        this.currentBiomeVec.copy(this.toBiomeVec);
        this.biomeProgress = THREE.MathUtils.clamp(1 - this.currentBiomeVec.x, 0, 1);
        this.isTransferring = false;
        this.emitSnapshot();
      } else {
        this.snapshotThrottleTimer += simDt;
        // Throttle React snapshot updates cleanly (~5 Hz) during radial biome waves
        if (this.snapshotThrottleTimer >= 0.2) {
          this.emitSnapshot();
        }
      }
    }

    const activeWaveActive =
      this.isTransferring || (this.waveProgress > 0.001 && this.waveProgress < 0.999);
    this.waveRadius = activeWaveActive ? THREE.MathUtils.lerp(-4, 78, this.waveProgress) : 78;

    const endpointBell = activeWaveActive ? Math.sin(this.waveProgress * Math.PI) : 0;
    const targetWaveIntensity = endpointBell * (this.isTransferring ? 1.0 : 0.72);
    this.waveIntensity = THREE.MathUtils.damp(this.waveIntensity, targetWaveIntensity, 8, simDt);

    const waveBump =
      this.waveRadius > -2 && this.waveRadius < 12
        ? Math.exp(-Math.pow((this.waveRadius - 2.5) / 3.8, 2)) * this.waveIntensity
        : 0;

    // 2. Drive physics (Ford Bronco G.O.A.T. vs JMC Dadao ATS + Crawl Control + Tank Turn)
    const isDadao = this.activeVehicle === 'dadao';
    const goat = GOAT_MODE_MAP[this.goatMode];
    const dadaoCfg = DADAO_MODE_MAP[this.dadaoMode];
    const powertrain = DADAO_POWERTRAIN_MAP[this.dadaoPowertrain];
    const crawlActive = isDadao && this.crawlControl;
    const tankTurnEnabled = isDadao && this.tankTurn;
    const activeCruiseSpeed = isDadao
      ? crawlActive
        ? 2.1
        : dadaoCfg.cruiseSpeed * powertrain.topSpeedScale
      : goat.cruiseSpeed;
    const activeMaxManualSpeed = isDadao
      ? crawlActive
        ? 3.8
        : dadaoCfg.maxManualSpeed * powertrain.topSpeedScale
      : goat.maxManualSpeed;
    const activeMaxReverse = isDadao
      ? dadaoCfg.maxReverseSpeed
      : this.goatMode === 'rock'
        ? -3.4
        : this.goatMode === 'baja'
          ? -6.5
          : -5.0;
    const activeAccelRate = isDadao ? dadaoCfg.accelRate * powertrain.accelScale : goat.accelRate;
    const activeRollingDrag = isDadao
      ? dadaoCfg.rollingDrag
      : this.goatMode === 'mud'
        ? 4.4
        : this.goatMode === 'rock'
          ? 5.2
          : 2.5;
    const activeCompatMode: GoatModeId = isDadao
      ? crawlActive
        ? 'rock'
        : dadaoCfg.compatGoatMode
      : this.goatMode;
    const activeDashLabel = isDadao
      ? tankTurnEnabled
        ? 'TANK'
        : crawlActive
          ? 'CRAWL'
          : dadaoCfg.shortLabel
      : goat.shortLabel;

    let steerAngle = 0;
    let accelPitchOffset = 0;
    let isBraking = false;
    let isReversing = false;
    let driftYawOffset = 0;
    this.tankTurnSteerInput = 0;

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
        const maxSpeed = activeMaxManualSpeed * (shift && throttleInput > 0 ? 1.08 : 1.0);
        const tankPivoting =
          tankTurnEnabled && Math.abs(steerInput) > 0.08 && Math.abs(this.currentSpeed) < 6.8;

        if (throttleInput > 0) {
          if (this.currentSpeed < -0.1) {
            this.currentSpeed = Math.min(0, this.currentSpeed + 18.0 * throttleMag * simDt);
            isBraking = true;
            accelPitchOffset = -0.04;
          } else {
            // Snow mode softens initial launch torque to minimize wheelspin
            const snowSmooth = isDadao && this.dadaoMode === 'snow' && this.currentSpeed < 4.5 ? 0.82 : 1.0;
            const boost = shift && !crawlActive ? 1.18 : 1.0;
            const prevSpd = this.currentSpeed;
            this.currentSpeed = Math.min(
              maxSpeed,
              this.currentSpeed + activeAccelRate * snowSmooth * boost * throttleMag * simDt,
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
              activeMaxReverse,
              this.currentSpeed - activeAccelRate * 0.85 * throttleMag * simDt,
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
        } else if (crawlActive) {
          // 蠕行模式 (Crawl Control): steady autonomous low-speed crawl while driver steers
          this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 2.1, 6.5, simDt);
        } else if (tankPivoting) {
          // 坦克掉头 (Tank Turn): gentle pivot crawl torque so inner rear wheel locks and rotates truck
          this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 1.65, 5.5, simDt);
        } else {
          // Natural off-road rolling resistance
          this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, activeRollingDrag, simDt);
          isReversing = this.currentSpeed < -0.15;
        }

        // Responsive manual steering + Dadao Tank Turn ultra-tight inner-rear-wheel pivot
        const absSpeed = Math.abs(this.currentSpeed);
        steerAngle = steerInput * (tankPivoting ? 0.62 : shift ? 0.56 : 0.44);

        if (tankPivoting) {
          this.tankTurnSteerInput = steerInput;
          const dirSign = this.currentSpeed >= -0.05 ? 1 : -1;
          const pivotAuthority = THREE.MathUtils.clamp(0.65 + absSpeed * 0.22, 0.65, 1.0);
          // Ultra-tight ~2.35 rad/s inner-rear-wheel pivot rotation
          const pivotTurnRate = steerInput * dirSign * 2.35 * pivotAuthority;
          this.broncoYaw += pivotTurnRate * simDt;
          // Wrap cleanly into [-PI, PI] during 360-capable Tank Turn pivots
          if (this.broncoYaw > Math.PI) this.broncoYaw -= Math.PI * 2;
          if (this.broncoYaw < -Math.PI) this.broncoYaw += Math.PI * 2;
        } else {
          if (absSpeed > 0.12) {
            const dirSign = this.currentSpeed >= 0 ? 1 : -1;
            const turnAuthority = Math.min(1, absSpeed / 3.4);
            const turnRate = steerInput * dirSign * (1.32 + (shift ? 0.62 : 0)) * turnAuthority;
            this.broncoYaw += turnRate * simDt;

            // Gentle caster self-alignment toward trail direction when wheel is straight
            if (steerInput === 0) {
              const trailYaw = Math.atan2(getTrailSlopeX(-this.travelZ), 1);
              const yawDiff = Math.atan2(
                Math.sin(trailYaw - this.broncoYaw),
                Math.cos(trailYaw - this.broncoYaw),
              );
              this.broncoYaw += yawDiff * (1 - Math.exp(-0.38 * simDt));
            }
          }

          // Smooth outer boundary guidance near ±22m flanking dunes
          if (this.manualOffsetX > 19.2 && this.broncoYaw < 0.05) {
            this.broncoYaw = THREE.MathUtils.damp(this.broncoYaw, 0.08, 4.5, simDt);
          } else if (this.manualOffsetX < -19.2 && this.broncoYaw > -0.05) {
            this.broncoYaw = THREE.MathUtils.damp(this.broncoYaw, -0.08, 4.5, simDt);
          }
          // Smoothly bring post-Tank-Turn headings back inside standard trail yaw corridor
          if (Math.abs(this.broncoYaw) > 0.92) {
            const targetClamped = THREE.MathUtils.clamp(this.broncoYaw, -0.92, 0.92);
            this.broncoYaw = THREE.MathUtils.damp(this.broncoYaw, targetClamped, 4.0, simDt);
          }
        }

        // Integrate 2D world displacement along vehicle heading (tighter radius during Tank Turn pivot)
        const moveScale = tankPivoting ? 0.36 : 1.0;
        const prevBroncoX = getTrailCenterX(-this.travelZ) + this.manualOffsetX;
        this.travelZ += this.currentSpeed * moveScale * Math.cos(this.broncoYaw) * simDt;
        const nextWorldX = prevBroncoX - Math.sin(this.broncoYaw) * this.currentSpeed * moveScale * simDt;
        const nextTrailX = getTrailCenterX(-this.travelZ);
        this.manualOffsetX = THREE.MathUtils.clamp(nextWorldX - nextTrailX, -22, 22);

        // Handbrake drift / Tank Turn outer-wheel churn / ATS Sand & Mud wheelspin plume
        const drifting = shift && absSpeed > 2.0 && (Math.abs(steerInput) > 0.05 || throttleInput > 0);
        let targetDrift = drifting ? 1.0 : 0.0;
        if (tankPivoting) {
          targetDrift = Math.max(targetDrift, 0.78);
        } else if (isDadao) {
          if (this.dadaoMode === 'snow') {
            targetDrift *= 0.55;
          } else if (this.dadaoMode === 'mud' && absSpeed > 1.5 && throttleInput > 0) {
            targetDrift = Math.max(targetDrift, 0.36);
          } else if (this.dadaoMode === 'sand' && absSpeed > 3.5 && throttleInput > 0) {
            targetDrift = Math.max(targetDrift, 0.42);
          }
        }
        this.driftIntensity = THREE.MathUtils.damp(this.driftIntensity, targetDrift, 7.5, simDt);
        driftYawOffset = steerInput * (tankPivoting ? 0.14 : 0.28) * this.driftIntensity;
      } else {
        // Autopilot cruising / Crawl Control / parked (smoothly returns off-trail offset back to trail centerline)
        const targetSpeed = this.isCruising ? activeCruiseSpeed : 0;
        const prevSpd = this.currentSpeed;
        const speedDamp = crawlActive ? 6.5 : 3.6;
        this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, targetSpeed, speedDamp, simDt);
        if (this.currentSpeed < prevSpd - 0.12 && !this.isCruising && this.currentSpeed > 0.4) {
          isBraking = true;
          accelPitchOffset = -0.032;
        }

        this.travelZ += this.currentSpeed * simDt;
        const wz = -this.travelZ;
        const slopeX = getTrailSlopeX(wz);
        const trailYaw = Math.atan2(slopeX, 1);

        // Smoothly damp manual off-trail excursion back toward trail center (0),
        // with gentle obstacle avoidance nudge around nearby solid colliders
        const prevOffset = this.manualOffsetX;
        const curBroncoX = getTrailCenterX(wz) + this.manualOffsetX;
        const avoidPush =
          this.isCruising && this.currentSpeed > 0.35
            ? this.computeAutopilotAvoidance(curBroncoX)
            : 0;
        const desiredOffset = avoidPush * 2.6;
        if (Math.abs(this.manualOffsetX - desiredOffset) > 0.002) {
          const returnRate = avoidPush !== 0 ? 3.2 : this.currentSpeed > 0.4 ? 1.85 : 0.9;
          this.manualOffsetX = THREE.MathUtils.damp(
            this.manualOffsetX,
            desiredOffset,
            returnRate,
            simDt,
          );
        } else {
          this.manualOffsetX = desiredOffset;
        }
        const lateralReturnVel = (this.manualOffsetX - prevOffset) / Math.max(0.001, simDt);
        const returnYawBias =
          this.currentSpeed > 0.5
            ? THREE.MathUtils.clamp(-lateralReturnVel / (this.currentSpeed + 2.5), -0.42, 0.42)
            : 0;
        const targetYaw = trailYaw + returnYawBias;
        // Shortest angular interpolation ensures clean recovery after a 180-deg Tank Turn
        const yawDelta = Math.atan2(
          Math.sin(targetYaw - this.broncoYaw),
          Math.cos(targetYaw - this.broncoYaw),
        );
        this.broncoYaw += yawDelta * (1 - Math.exp(-4.5 * simDt));

        const aheadSlope = getTrailSlopeX(wz - 4.5);
        steerAngle = THREE.MathUtils.clamp(
          (aheadSlope - slopeX) * (tankTurnEnabled ? 2.8 : 2.2) + returnYawBias * 0.85,
          -0.44,
          0.44,
        );

        const autoDrift =
          isDadao && this.isCruising && this.currentSpeed > 2.5
            ? this.dadaoMode === 'sand'
              ? 0.22
              : this.dadaoMode === 'mud'
                ? 0.18
                : 0
            : 0;
        this.driftIntensity = THREE.MathUtils.damp(this.driftIntensity, autoDrift, 6.5, simDt);
      }

      // 2B. Solve Environment Contact Physics & Impulse Solver + decay chassis shock/camera trauma
      this.solveEnvironmentCollisions(simDt);

      const springK = 68;
      const springDamp = 11.5;
      this.impactPitchVel += (-springK * this.impactPitchShock - springDamp * this.impactPitchVel) * simDt;
      this.impactPitchShock = THREE.MathUtils.clamp(
        this.impactPitchShock + this.impactPitchVel * simDt,
        -0.18,
        0.18,
      );
      this.impactRollVel += (-springK * this.impactRollShock - springDamp * this.impactRollVel) * simDt;
      this.impactRollShock = THREE.MathUtils.clamp(
        this.impactRollShock + this.impactRollVel * simDt,
        -0.22,
        0.22,
      );
      this.cameraTrauma = Math.max(0, this.cameraTrauma - simDt * 2.4);
    }

    // 3. Position active vehicle with 4-wheel rotated footprint terrain grounding
    _prevBroncoPos.copy(this.activeRig.root.position);
    // Settle any post-swap wheelbase height delta within ~0.18 s (zero vertical jolt)
    this.vehicleSwapHeightBlend = THREE.MathUtils.damp(this.vehicleSwapHeightBlend, 0, 22, simDt);
    this.positionBronco(
      simDt,
      waveBump,
      steerAngle,
      accelPitchOffset,
      isBraking,
      isReversing,
      driftYawOffset,
    );
    // Keep open-air roof/door/Mobox/tailgate transitions responsive even while frozen in Photo Mode
    this.activeRig.updateOpenAir(dt);

    const dx = this.activeRig.root.position.x - _prevBroncoPos.x;
    const dy = this.activeRig.root.position.y - _prevBroncoPos.y;

    // 4. Update Camera (stays live even while frozen in Photo Mode!)
    this.updateCamera(dt, dx, dy);

    // 5. Update Camp Mode procedural rig & grounded stone-ring campfire
    const forestNonSnowMix = this.getNonSnowForestMix();
    const snowWeight = this.currentBiomeVec.z;
    this.camp.update(
      simDt,
      this.elapsed,
      this.campMode,
      this.activeRig.root.position,
      this.broncoYaw,
      this.travelZ,
      forestNonSnowMix,
      this.waveRadius,
      this.waveDirection,
      this.fromBiomeVec,
      this.toBiomeVec,
      this.waveProgress,
      this.activeRig.bodyGroup,
    );

    // 6. Live 12" Cabin Infotainment Screen redraws ONLY in the cockpit camera.
    //    In external hero/chase/profile views the screen is tiny behind tinted glass, so skipping
    //    those redraws removes the periodic gl.texImage2D upload that micro-stutters cruising.
    if (this.dashBlockTimer > 0) {
      this.dashBlockTimer -= dt;
    } else if (this.cameraPreset === 'cockpit') {
      this.dashUpdateTimer += dt;
      if (this.dashDirty || this.dashUpdateTimer >= 0.1) {
        this.dashUpdateTimer = 0;
        this.dashDirty = false;
        const dashChanged =
          Math.abs(this.travelZ - this.lastDashTravelZ) > 0.02 ||
          Math.abs(this.manualOffsetX - this.lastDashOffset) > 0.01 ||
          this.pitchDeg !== this.lastDashPitch ||
          this.rollDeg !== this.lastDashRoll ||
          Math.abs(this.biomeProgress - this.lastDashBiome) > 0.005 ||
          activeDashLabel !== this.lastDashGoat ||
          this.speedKmh !== this.lastDashSpeed;
        if (dashChanged) {
          this.lastDashTravelZ = this.travelZ;
          this.lastDashOffset = this.manualOffsetX;
          this.lastDashPitch = this.pitchDeg;
          this.lastDashRoll = this.rollDeg;
          this.lastDashBiome = this.biomeProgress;
          this.lastDashGoat = activeDashLabel;
          this.lastDashSpeed = this.speedKmh;
          this.textures.updateDashScreen(
            this.travelZ,
            this.manualOffsetX,
            this.pitchDeg,
            this.rollDeg,
            this.biomeProgress,
            activeDashLabel,
            this.speedKmh,
          );
        }
      }
    }

    // 7. Throttled HUD Telemetry updates (~6.7 Hz when values change; never double-fires during transfer)
    this.telemetryTimer += simDt;
    if (!this.isTransferring && this.telemetryTimer >= 0.15) {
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

    const broncoX = this.activeRig.root.position.x;
    this.terrain.update(
      this.travelZ,
      broncoX,
      forestNonSnowMix,
      this.waveRadius,
      this.waveDirection,
      this.waveIntensity,
      this.weatherMix,
      this.elapsed,
      this.fromBiomeVec,
      this.toBiomeVec,
      this.waveProgress,
    );

    // Compute 24h solar arc & twilight/night factors before updating atmosphere & sky
    const { sunElevation, sunAzimuthCos, nightFactor, sunsetFactor } = this.computeTimeFactors();
    this.updateSunDirection(
      Math.max(forestNonSnowMix, snowWeight),
      sunElevation,
      sunAzimuthCos,
      nightFactor,
    );

    const { sunGlareFactor, canopyDappleLight } = this.atmosphere.update(
      simDt,
      this.elapsed,
      this.travelZ,
      this.currentSpeed,
      broncoX,
      this.activeRig.root.position.y,
      forestNonSnowMix,
      this.waveRadius,
      this.waveDirection,
      _sunDir,
      this.camera,
      this.weatherEnabled,
      nightFactor,
      sunsetFactor,
      snowWeight,
    );

    this.updateAtmosphere(sunGlareFactor, canopyDappleLight, nightFactor, sunsetFactor, dt);

    this.biomeProps.update(
      this.travelZ,
      broncoX,
      forestNonSnowMix,
      this.waveRadius,
      this.waveDirection,
      this.elapsed,
      this.fromBiomeVec,
      this.toBiomeVec,
      this.waveProgress,
    );

    this.activeRig.getRearWheelWorldPositions(_rearLeftPos, _rearRightPos);
    this.particles.update(
      simDt,
      this.elapsed,
      this.currentSpeed,
      broncoX,
      forestNonSnowMix,
      this.waveRadius,
      this.waveDirection,
      this.waveIntensity,
      _rearLeftPos,
      _rearRightPos,
      this.activeRig.root.position.y,
      nightFactor,
      activeCompatMode,
      this.driftIntensity,
      snowWeight,
      this.weatherEnabled,
    );

    this.audio.update(
      forestNonSnowMix,
      isFrozen ? 0 : this.currentSpeed,
      activeCompatMode,
      isFrozen ? 0 : this.driftIntensity,
      this.camp.getDeployProgress(),
      snowWeight,
    );
  }

  private renderFrame(): void {
    this.renderer.info.reset();
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.lastFrameCalls = this.renderer.info.render.calls;
    this.lastFrameTriangles = this.renderer.info.render.triangles;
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
    this.broncoRig.dispose();
    this.dadaoRig.dispose();
    this.biomeProps.dispose();
    this.particles.dispose();
    this.atmosphere.dispose();
    this.textures.dispose();
    this.audio.dispose();
    this.envIbl.dispose();
    if (
      typeof window !== 'undefined' &&
      (window as unknown as { __OVERLAND_ENGINE__?: BroncoSceneEngine }).__OVERLAND_ENGINE__ ===
        this
    ) {
      delete (window as unknown as { __OVERLAND_ENGINE__?: BroncoSceneEngine })
        .__OVERLAND_ENGINE__;
    }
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
