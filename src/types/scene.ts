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
  biomeWeights?: BiomeWeights;
  lastImpact?: { kind: string; intensity: number; timestamp: number } | null;
}
