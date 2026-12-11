export type CameraPresetId = 'hero' | 'chase' | 'profile' | 'aerial';

export type BiomeTarget = 'desert' | 'forest';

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
    hex: '#DF6E1C',
    roofHex: '#2A2D31',
    metalness: 0.42,
    roughness: 0.24,
  },
  {
    id: 'eruption-green',
    name: 'Eruption Green',
    hex: '#1E4D36',
    roofHex: '#E9E4D8',
    metalness: 0.48,
    roughness: 0.22,
  },
  {
    id: 'area-51',
    name: 'Area 51',
    hex: '#55727E',
    roofHex: '#282B2F',
    metalness: 0.28,
    roughness: 0.28,
  },
  {
    id: 'cactus-gray',
    name: 'Cactus Gray',
    hex: '#A8B3AC',
    roofHex: '#25282C',
    metalness: 0.22,
    roughness: 0.30,
  },
  {
    id: 'race-red',
    name: 'Race Red',
    hex: '#BA2525',
    roofHex: '#EDE8DC',
    metalness: 0.38,
    roughness: 0.22,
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
];

export interface SceneSnapshot {
  /** 0 = pure Desert, 1 = pure Forest */
  biomeProgress: number;
  isTransferring: boolean;
  targetBiome: BiomeTarget;
  isCruising: boolean;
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
}
