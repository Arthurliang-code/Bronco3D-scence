export type CameraPresetId = 'hero' | 'chase' | 'profile' | 'aerial' | 'cockpit' | 'wheel';

export type BiomeTarget = 'desert' | 'forest' | 'snow';

export type VehicleId = 'bronco' | 'dadao';

export interface BiomeWeights {
  desert: number;
  forest: number;
  snow: number;
}

export type PhotoAspect = 'full' | '16:9' | '21:9';

export type TimePresetId = 'dawn' | 'day' | 'sunset' | 'night';

export interface TimePresetConfig {
  id: TimePresetId;
  label: string;
  hour: number;
}

export const TIME_PRESETS: TimePresetConfig[] = [
  { id: 'dawn', label: 'Dawn', hour: 6.2 },
  { id: 'day', label: 'Day', hour: 14.2 },
  { id: 'sunset', label: 'Sunset', hour: 18.2 },
  { id: 'night', label: 'Night', hour: 22.5 },
];

export type DriveMode = 'autopilot' | 'manual';

export type GoatModeId = 'normal' | 'baja' | 'mud' | 'rock';

export interface GoatModeConfig {
  id: GoatModeId;
  label: string;
  shortLabel: string;
  cruiseSpeed: number;
  maxManualSpeed: number;
  accelRate: number;
  suspensionTravel: number;
  suspensionFreq: number;
  articulationScale: number;
  plumeRate: number;
  plumeVelocity: number;
  plumeSize: number;
  plumeTintHex: number;
  plumeTintMix: number;
  enginePitchScale: number;
  engineFilterHz: number;
  tireNoiseScale: number;
  accentHex: string;
}

export const GOAT_MODES: GoatModeConfig[] = [
  {
    id: 'normal',
    label: 'Normal',
    shortLabel: 'NORM',
    cruiseSpeed: 6.4,
    maxManualSpeed: 13.5,
    accelRate: 6.8,
    suspensionTravel: 1.0,
    suspensionFreq: 1.0,
    articulationScale: 1.0,
    plumeRate: 1.0,
    plumeVelocity: 1.0,
    plumeSize: 1.0,
    plumeTintHex: 0xd29c68,
    plumeTintMix: 0.0,
    enginePitchScale: 1.0,
    engineFilterHz: 185,
    tireNoiseScale: 1.0,
    accentHex: '#e88a3a',
  },
  {
    id: 'baja',
    label: 'Baja',
    shortLabel: 'BAJA',
    cruiseSpeed: 11.4,
    maxManualSpeed: 21.0,
    accelRate: 11.2,
    suspensionTravel: 1.65,
    suspensionFreq: 1.38,
    articulationScale: 1.18,
    plumeRate: 2.2,
    plumeVelocity: 1.85,
    plumeSize: 1.32,
    plumeTintHex: 0xe6ad6e,
    plumeTintMix: 0.45,
    enginePitchScale: 1.32,
    engineFilterHz: 310,
    tireNoiseScale: 1.45,
    accentHex: '#f59e0b',
  },
  {
    id: 'mud',
    label: 'Mud',
    shortLabel: 'MUD',
    cruiseSpeed: 5.2,
    maxManualSpeed: 11.5,
    accelRate: 5.8,
    suspensionTravel: 1.45,
    suspensionFreq: 0.86,
    articulationScale: 1.38,
    plumeRate: 1.55,
    plumeVelocity: 1.2,
    plumeSize: 1.2,
    plumeTintHex: 0x4b3827,
    plumeTintMix: 0.72,
    enginePitchScale: 0.92,
    engineFilterHz: 170,
    tireNoiseScale: 1.32,
    accentHex: '#b38353',
  },
  {
    id: 'rock',
    label: 'Rock',
    shortLabel: 'ROCK',
    cruiseSpeed: 2.6,
    maxManualSpeed: 6.8,
    accelRate: 4.4,
    suspensionTravel: 1.9,
    suspensionFreq: 0.56,
    articulationScale: 1.68,
    plumeRate: 0.3,
    plumeVelocity: 0.52,
    plumeSize: 0.75,
    plumeTintHex: 0x9b8c7c,
    plumeTintMix: 0.25,
    enginePitchScale: 0.72,
    engineFilterHz: 135,
    tireNoiseScale: 0.58,
    accentHex: '#6eb5a0',
  },
];

export const GOAT_MODE_MAP: Record<GoatModeId, GoatModeConfig> = {
  normal: GOAT_MODES[0],
  baja: GOAT_MODES[1],
  mud: GOAT_MODES[2],
  rock: GOAT_MODES[3],
};

/** Authentic JMC Dadao 敢探者 ATS 全地形驾驶模式 (Dadao-only; G.O.A.T. stays Ford Bronco-only) */
export type DadaoModeId = 'eco' | 'sport' | 'snow' | 'mud' | 'sand' | 'rock';

export interface DadaoModeConfig {
  id: DadaoModeId;
  label: string;
  zhLabel: string;
  shortLabel: string;
  cruiseSpeed: number;
  maxManualSpeed: number;
  maxReverseSpeed: number;
  accelRate: number;
  rollingDrag: number;
  wheelspinScale: number;
  suspensionTravel: number;
  suspensionFreq: number;
  articulationScale: number;
  plumeRate: number;
  plumeVelocity: number;
  plumeSize: number;
  plumeTintHex: number;
  plumeTintMix: number;
  enginePitchScale: number;
  engineFilterHz: number;
  tireNoiseScale: number;
  accentHex: string;
  /** Closest legacy GoatModeId proxy for shared particle/audio subsystems */
  compatGoatMode: GoatModeId;
}

export const DADAO_MODES: DadaoModeConfig[] = [
  {
    id: 'eco',
    label: 'Eco',
    zhLabel: '经济',
    shortLabel: 'ECO',
    cruiseSpeed: 5.8,
    maxManualSpeed: 12.2,
    maxReverseSpeed: -4.5,
    accelRate: 5.4,
    rollingDrag: 2.1,
    wheelspinScale: 0.85,
    suspensionTravel: 0.92,
    suspensionFreq: 0.94,
    articulationScale: 0.95,
    plumeRate: 0.72,
    plumeVelocity: 0.85,
    plumeSize: 0.9,
    plumeTintHex: 0xd29c68,
    plumeTintMix: 0.0,
    enginePitchScale: 0.88,
    engineFilterHz: 165,
    tireNoiseScale: 0.82,
    accentHex: '#34d399',
    compatGoatMode: 'normal',
  },
  {
    id: 'sport',
    label: 'Sport',
    zhLabel: '运动',
    shortLabel: 'SPRT',
    cruiseSpeed: 10.6,
    maxManualSpeed: 20.5,
    maxReverseSpeed: -6.2,
    accelRate: 11.4,
    rollingDrag: 2.3,
    wheelspinScale: 1.18,
    suspensionTravel: 1.12,
    suspensionFreq: 1.32,
    articulationScale: 0.92,
    plumeRate: 1.45,
    plumeVelocity: 1.48,
    plumeSize: 1.12,
    plumeTintHex: 0xe0a268,
    plumeTintMix: 0.2,
    enginePitchScale: 1.26,
    engineFilterHz: 295,
    tireNoiseScale: 1.25,
    accentHex: '#ef4444',
    compatGoatMode: 'baja',
  },
  {
    id: 'snow',
    label: 'Snow',
    zhLabel: '雪地',
    shortLabel: 'SNOW',
    cruiseSpeed: 4.8,
    maxManualSpeed: 10.2,
    maxReverseSpeed: -3.8,
    accelRate: 4.2,
    rollingDrag: 2.8,
    wheelspinScale: 0.62,
    suspensionTravel: 1.1,
    suspensionFreq: 0.84,
    articulationScale: 1.08,
    plumeRate: 0.65,
    plumeVelocity: 0.78,
    plumeSize: 0.92,
    plumeTintHex: 0xe8f4ff,
    plumeTintMix: 0.65,
    enginePitchScale: 0.86,
    engineFilterHz: 158,
    tireNoiseScale: 0.72,
    accentHex: '#60a5fa',
    compatGoatMode: 'normal',
  },
  {
    id: 'mud',
    label: 'Mud',
    zhLabel: '泥地',
    shortLabel: 'MUD',
    cruiseSpeed: 5.0,
    maxManualSpeed: 11.2,
    maxReverseSpeed: -4.4,
    accelRate: 5.9,
    rollingDrag: 4.8,
    wheelspinScale: 1.38,
    suspensionTravel: 1.52,
    suspensionFreq: 0.84,
    articulationScale: 1.42,
    plumeRate: 1.78,
    plumeVelocity: 1.32,
    plumeSize: 1.26,
    plumeTintHex: 0x4b3827,
    plumeTintMix: 0.76,
    enginePitchScale: 0.96,
    engineFilterHz: 178,
    tireNoiseScale: 1.38,
    accentHex: '#b38353',
    compatGoatMode: 'mud',
  },
  {
    id: 'sand',
    label: 'Sand',
    zhLabel: '沙地',
    shortLabel: 'SAND',
    cruiseSpeed: 11.6,
    maxManualSpeed: 21.8,
    maxReverseSpeed: -6.6,
    accelRate: 11.6,
    rollingDrag: 2.9,
    wheelspinScale: 1.45,
    suspensionTravel: 1.62,
    suspensionFreq: 1.36,
    articulationScale: 1.2,
    plumeRate: 2.35,
    plumeVelocity: 1.92,
    plumeSize: 1.36,
    plumeTintHex: 0xe6ad6e,
    plumeTintMix: 0.52,
    enginePitchScale: 1.34,
    engineFilterHz: 315,
    tireNoiseScale: 1.48,
    accentHex: '#f59e0b',
    compatGoatMode: 'baja',
  },
  {
    id: 'rock',
    label: 'Rock',
    zhLabel: '岩石',
    shortLabel: 'ROCK',
    cruiseSpeed: 2.5,
    maxManualSpeed: 6.4,
    maxReverseSpeed: -3.2,
    accelRate: 4.5,
    rollingDrag: 5.6,
    wheelspinScale: 0.92,
    suspensionTravel: 1.95,
    suspensionFreq: 0.54,
    articulationScale: 1.74,
    plumeRate: 0.28,
    plumeVelocity: 0.5,
    plumeSize: 0.74,
    plumeTintHex: 0x9b8c7c,
    plumeTintMix: 0.25,
    enginePitchScale: 0.7,
    engineFilterHz: 132,
    tireNoiseScale: 0.56,
    accentHex: '#6eb5a0',
    compatGoatMode: 'rock',
  },
];

export const DADAO_MODE_MAP: Record<DadaoModeId, DadaoModeConfig> = {
  eco: DADAO_MODES[0],
  sport: DADAO_MODES[1],
  snow: DADAO_MODES[2],
  mud: DADAO_MODES[3],
  sand: DADAO_MODES[4],
  rock: DADAO_MODES[5],
};
export interface PaintFinish {
  id: string;
  name: string;
  hex: string;
  roofHex: string;
  metalness: number;
  roughness: number;
}

export const BRONCO_PAINTS: PaintFinish[] = [
  {
    id: 'cyber-orange',
    name: 'Cyber Orange',
    hex: '#D96214',
    roofHex: '#2A2D31',
    metalness: 0.46,
    roughness: 0.26,
  },
  {
    id: 'eruption-green',
    name: 'Eruption Green',
    hex: '#194831',
    roofHex: '#E9E4D8',
    metalness: 0.50,
    roughness: 0.24,
  },
  {
    id: 'area-51',
    name: 'Area 51',
    hex: '#4B6A77',
    roofHex: '#282B2F',
    metalness: 0.30,
    roughness: 0.30,
  },
  {
    id: 'cactus-gray',
    name: 'Cactus Gray',
    hex: '#9AA79F',
    roofHex: '#25282C',
    metalness: 0.24,
    roughness: 0.32,
  },
  {
    id: 'race-red',
    name: 'Race Red',
    hex: '#B51E1E',
    roofHex: '#EDE8DC',
    metalness: 0.42,
    roughness: 0.25,
  },
];

export const DADAO_PAINTS: PaintFinish[] = [
  {
    id: 'alpine-white',
    name: 'Alpine White',
    hex: '#ECEEEB',
    roofHex: '#23272C',
    metalness: 0.26,
    roughness: 0.22,
  },
  {
    id: 'canyon-copper',
    name: 'Canyon Copper',
    hex: '#B85A2B',
    roofHex: '#23262A',
    metalness: 0.56,
    roughness: 0.24,
  },
  {
    id: 'obsidian-black',
    name: 'Obsidian Black',
    hex: '#1A1E24',
    roofHex: '#14171B',
    metalness: 0.52,
    roughness: 0.20,
  },
  {
    id: 'glacier-silver',
    name: 'Glacier Silver',
    hex: '#AEB9C4',
    roofHex: '#22262B',
    metalness: 0.68,
    roughness: 0.22,
  },
  {
    id: 'desert-sand',
    name: 'Desert Sand',
    hex: '#C7B08A',
    roofHex: '#26292D',
    metalness: 0.28,
    roughness: 0.30,
  },
  {
    id: 'forest-moss',
    name: 'Forest Moss',
    hex: '#2F4A38',
    roofHex: '#22262A',
    metalness: 0.48,
    roughness: 0.25,
  },
];

export interface CameraPresetConfig {
  id: CameraPresetId;
  label: string;
}

export const CAMERA_PRESETS: CameraPresetConfig[] = [
  { id: 'hero', label: 'Hero 3/4' },
  { id: 'chase', label: 'Chase' },
  { id: 'profile', label: 'Profile' },
  { id: 'aerial', label: 'Aerial' },
  { id: 'cockpit', label: 'Cockpit' },
  { id: 'wheel', label: 'Wheel' },
];

export interface SceneSnapshot {
  /** 0 = pure Desert, 1 = pure Forest */
  biomeProgress: number;
  isTransferring: boolean;
  targetBiome: BiomeTarget;
  isCruising: boolean;
  driveMode: DriveMode;
  goatMode: GoatModeId;
  campMode: boolean;
  lightsOn: boolean;
  weatherEnabled: boolean;
  paintId: string;
  cameraPreset: CameraPresetId;
  audioEnabled: boolean;
  /** 24-hour clock in [0, 24), default 14.5 */
  timeOfDay: number;
  roofOff: boolean;
  doorsOff: boolean;
  licensePlate: string;
  photoMode: boolean;
  photoFrozen: boolean;
  cameraFov: number;
  speedKmh: number;
  pitchDeg: number;
  rollDeg: number;
  activeVehicle?: VehicleId;
  dadaoMode?: DadaoModeId;
  crawlControl?: boolean;
  tankTurn?: boolean;
  biomeWeights?: BiomeWeights;
  lastImpact?: { kind: string; intensity: number; timestamp: number } | null;
}
