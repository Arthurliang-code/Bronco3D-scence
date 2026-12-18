import {
  BRONCO_PAINTS,
  DADAO_DAMPERS,
  DADAO_PAINTS,
  DADAO_POWERTRAINS,
  DEFAULT_DADAO_PAINT_ID,
  type DadaoDamperModeId,
  type DadaoPowertrainId,
  type VehicleId,
} from './scene';

export const VEHICLE_CONFIG_VERSION = 1 as const;
export const DEFAULT_BRONCO_PLATE = 'BRN 066';
export const DEFAULT_DADAO_PLATE = 'JMC DAO';

export type TireSpecId = '32-at' | '35-mt';
export type RimStyleId = 'factory-alloy' | 'beadlock';

export const TIRE_SPEC_IDS: readonly TireSpecId[] = ['32-at', '35-mt'] as const;
export const RIM_STYLE_IDS: readonly RimStyleId[] = ['factory-alloy', 'beadlock'] as const;

export const VEHICLE_WHEEL_RADIUS: Record<VehicleId, Record<TireSpecId, number>> = {
  bronco: { '32-at': 0.455, '35-mt': 0.49 },
  dadao: { '32-at': 0.465, '35-mt': 0.498 },
};

export function getWheelRadiusForConfig(vehicle: VehicleId, tireSpec: TireSpecId): number {
  const radii = VEHICLE_WHEEL_RADIUS[vehicle] ?? VEHICLE_WHEEL_RADIUS.bronco;
  return radii[tireSpec] ?? radii[getDefaultTireSpec(vehicle)];
}

export interface BroncoConfigOptions {
  roofOff: boolean;
  doorsOff: boolean;
  winch: boolean;
  roofGear: boolean;
}

export interface DadaoConfigOptions {
  powertrain: DadaoPowertrainId;
  damper: DadaoDamperModeId;
  mobox: boolean;
  tailgateOpen: boolean;
  snorkel: boolean;
}

export interface VehicleConfig {
  version: typeof VEHICLE_CONFIG_VERSION;
  vehicle: VehicleId;
  paintId: string;
  licensePlate: string;
  tireSpec: TireSpecId;
  rimStyle: RimStyleId;
  bronco: BroncoConfigOptions;
  dadao: DadaoConfigOptions;
}

export type CatalogCategoryId = 'paint' | 'wheels' | 'powertrain' | 'chassis' | 'bodyKit' | 'offroadHardware';

export type ConfigFieldPath =
  | 'paintId'
  | 'tireSpec'
  | 'rimStyle'
  | 'bronco.roofOff'
  | 'bronco.doorsOff'
  | 'bronco.winch'
  | 'bronco.roofGear'
  | 'dadao.powertrain'
  | 'dadao.damper'
  | 'dadao.mobox'
  | 'dadao.tailgateOpen'
  | 'dadao.snorkel';

export interface FieldPredicate {
  field: ConfigFieldPath;
  equals: string | boolean;
}

export interface CatalogRuntimeContext {
  campMode: boolean;
}

export interface FieldRequirement {
  predicate: FieldPredicate;
  reasonKey: string;
}

export interface FieldConflict {
  predicate: FieldPredicate;
  reasonKey: string;
}

export interface RuntimeGuard {
  whenCampMode: 'lock' | 'auto-stow-camp';
  reasonKey: string;
}

export interface CapabilityRule {
  compatibleWith: readonly VehicleId[];
  requires?: readonly FieldRequirement[];
  conflictsWith?: readonly FieldConflict[];
  runtimeGuard?: RuntimeGuard;
}

export interface CatalogOption extends CapabilityRule {
  skuId: string;
  /** Owning vehicle for single-vehicle SKUs; omitted for dual-vehicle shared SKUs */
  vehicle?: VehicleId;
  category: CatalogCategoryId;
  groupKey?: string;
  field: ConfigFieldPath;
  value: string | boolean;
  labelKey: string;
  swatchHex?: string;
  isDefault: boolean;
  /** Vehicles for which this shared SKU is the factory default */
  defaultFor?: readonly VehicleId[];
}

export interface CatalogCategory {
  id: CatalogCategoryId;
  labelKey: string;
}

export type OptionAvailabilityStatus = 'available' | 'locked';

export interface OptionAvailability {
  skuId: string;
  status: OptionAvailabilityStatus;
  reasonKey?: string;
  selected: boolean;
  autoStowCamp: boolean;
}

export interface NormalizeResult {
  config: VehicleConfig;
  adjustments: string[];
}

const DEFAULT_VEHICLE: VehicleId = 'bronco';

const DEFAULT_BRONCO_OPTIONS: BroncoConfigOptions = {
  roofOff: false,
  doorsOff: false,
  winch: true,
  roofGear: true,
};

const DEFAULT_DADAO_OPTIONS: DadaoConfigOptions = {
  powertrain: 'diesel-25t',
  damper: 'overland',
  mobox: false,
  tailgateOpen: false,
  snorkel: true,
};

const BRONCO_COMPAT: readonly VehicleId[] = ['bronco'];
const DADAO_COMPAT: readonly VehicleId[] = ['dadao'];
const DUAL_VEHICLE_COMPAT: readonly VehicleId[] = ['bronco', 'dadao'];

const BRONCO_PAINT_IDS: readonly string[] = BRONCO_PAINTS.map((paint) => paint.id);
const DADAO_PAINT_IDS: readonly string[] = DADAO_PAINTS.map((paint) => paint.id);
const DADAO_POWERTRAIN_IDS: readonly DadaoPowertrainId[] = DADAO_POWERTRAINS.map((item) => item.id);
const DADAO_DAMPER_IDS: readonly DadaoDamperModeId[] = DADAO_DAMPERS.map((item) => item.id);

function getDefaultTireSpec(vehicle: VehicleId): TireSpecId {
  return vehicle === 'bronco' ? '35-mt' : '32-at';
}

function getDefaultRimStyle(vehicle: VehicleId): RimStyleId {
  return vehicle === 'bronco' ? 'beadlock' : 'factory-alloy';
}

export const CATALOG_CATEGORIES: readonly CatalogCategory[] = [
  { id: 'paint', labelKey: 'category.paint' },
  { id: 'wheels', labelKey: 'wheels' },
  { id: 'powertrain', labelKey: 'category.powertrain' },
  { id: 'chassis', labelKey: 'category.chassis' },
  { id: 'bodyKit', labelKey: 'category.bodyKit' },
  { id: 'offroadHardware', labelKey: 'category.offroadHardware' },
];

const BRONCO_PAINT_OPTIONS: CatalogOption[] = BRONCO_PAINTS.map((paint, index) => ({
  skuId: `paint:bronco:${paint.id}`,
  vehicle: 'bronco',
  category: 'paint',
  field: 'paintId',
  value: paint.id,
  labelKey: `paint.${paint.id}`,
  swatchHex: paint.hex,
  isDefault: index === 0,
  compatibleWith: BRONCO_COMPAT,
}));

const BRONCO_BODY_KIT_OPTIONS: CatalogOption[] = [
  {
    skuId: 'bronco:roof:hardtop',
    vehicle: 'bronco',
    category: 'bodyKit',
    field: 'bronco.roofOff',
    value: false,
    labelKey: 'broncoHardtop',
    isDefault: true,
    compatibleWith: BRONCO_COMPAT,
  },
  {
    skuId: 'bronco:roof:open',
    vehicle: 'bronco',
    category: 'bodyKit',
    field: 'bronco.roofOff',
    value: true,
    labelKey: 'broncoOpenTop',
    isDefault: false,
    compatibleWith: BRONCO_COMPAT,
    runtimeGuard: { whenCampMode: 'auto-stow-camp', reasonKey: 'willStowCamp' },
  },
  {
    skuId: 'bronco:doors:mounted',
    vehicle: 'bronco',
    category: 'bodyKit',
    field: 'bronco.doorsOff',
    value: false,
    labelKey: 'broncoDoorsOn',
    isDefault: true,
    compatibleWith: BRONCO_COMPAT,
  },
  {
    skuId: 'bronco:doors:removed',
    vehicle: 'bronco',
    category: 'bodyKit',
    field: 'bronco.doorsOff',
    value: true,
    labelKey: 'broncoDoorsOff',
    isDefault: false,
    compatibleWith: BRONCO_COMPAT,
  },
];

const BRONCO_OFFROAD_HARDWARE_OPTIONS: CatalogOption[] = [
  {
    skuId: 'bronco:winch:mounted',
    vehicle: 'bronco',
    category: 'offroadHardware',
    field: 'bronco.winch',
    value: true,
    labelKey: 'broncoWinchOn',
    isDefault: true,
    compatibleWith: BRONCO_COMPAT,
  },
  {
    skuId: 'bronco:winch:removed',
    vehicle: 'bronco',
    category: 'offroadHardware',
    field: 'bronco.winch',
    value: false,
    labelKey: 'broncoWinchOff',
    isDefault: false,
    compatibleWith: BRONCO_COMPAT,
  },
  {
    skuId: 'bronco:roofGear:expedition',
    vehicle: 'bronco',
    category: 'offroadHardware',
    field: 'bronco.roofGear',
    value: true,
    labelKey: 'broncoRoofGearOn',
    isDefault: true,
    compatibleWith: BRONCO_COMPAT,
    requires: [{ predicate: { field: 'bronco.roofOff', equals: false }, reasonKey: 'requiresHardtop' }],
  },
  {
    skuId: 'bronco:roofGear:clean',
    vehicle: 'bronco',
    category: 'offroadHardware',
    field: 'bronco.roofGear',
    value: false,
    labelKey: 'broncoRoofGearOff',
    isDefault: false,
    compatibleWith: BRONCO_COMPAT,
  },
];

const DADAO_PAINT_OPTIONS: CatalogOption[] = DADAO_PAINTS.map((paint) => ({
  skuId: `paint:dadao:${paint.id}`,
  vehicle: 'dadao',
  category: 'paint',
  field: 'paintId',
  value: paint.id,
  labelKey: `paint.${paint.id}`,
  swatchHex: paint.hex,
  isDefault: paint.id === DEFAULT_DADAO_PAINT_ID,
  compatibleWith: DADAO_COMPAT,
}));

const DADAO_POWERTRAIN_OPTIONS: CatalogOption[] = [
  {
    skuId: 'dadao:pt:diesel-25t',
    vehicle: 'dadao',
    category: 'powertrain',
    field: 'dadao.powertrain',
    value: 'diesel-25t',
    labelKey: 'dadaoDiesel25t',
    isDefault: true,
    compatibleWith: DADAO_COMPAT,
  },
  {
    skuId: 'dadao:pt:gas-23t',
    vehicle: 'dadao',
    category: 'powertrain',
    field: 'dadao.powertrain',
    value: 'gas-23t',
    labelKey: 'dadaoGas23t',
    isDefault: false,
    compatibleWith: DADAO_COMPAT,
  },
];

const DADAO_CHASSIS_OPTIONS: CatalogOption[] = [
  {
    skuId: 'dadao:damper:comfort',
    vehicle: 'dadao',
    category: 'chassis',
    field: 'dadao.damper',
    value: 'comfort',
    labelKey: 'dadaoDamperComfort',
    isDefault: false,
    compatibleWith: DADAO_COMPAT,
  },
  {
    skuId: 'dadao:damper:overland',
    vehicle: 'dadao',
    category: 'chassis',
    field: 'dadao.damper',
    value: 'overland',
    labelKey: 'dadaoDamperOverland',
    isDefault: true,
    compatibleWith: DADAO_COMPAT,
  },
  {
    skuId: 'dadao:damper:extreme',
    vehicle: 'dadao',
    category: 'chassis',
    field: 'dadao.damper',
    value: 'extreme',
    labelKey: 'dadaoDamperExtreme',
    isDefault: false,
    compatibleWith: DADAO_COMPAT,
  },
];

const DADAO_BODY_KIT_OPTIONS: CatalogOption[] = [
  {
    skuId: 'dadao:bed:sport-rack',
    vehicle: 'dadao',
    category: 'bodyKit',
    field: 'dadao.mobox',
    value: false,
    labelKey: 'dadaoSportRack',
    isDefault: true,
    compatibleWith: DADAO_COMPAT,
    runtimeGuard: { whenCampMode: 'lock', reasonKey: 'lockedByDadaoCamp' },
  },
  {
    skuId: 'dadao:bed:mobox',
    vehicle: 'dadao',
    category: 'bodyKit',
    field: 'dadao.mobox',
    value: true,
    labelKey: 'dadaoMobox',
    isDefault: false,
    compatibleWith: DADAO_COMPAT,
  },
  {
    skuId: 'dadao:tailgate:closed',
    vehicle: 'dadao',
    category: 'bodyKit',
    field: 'dadao.tailgateOpen',
    value: false,
    labelKey: 'dadaoTailgateClosed',
    isDefault: true,
    compatibleWith: DADAO_COMPAT,
    runtimeGuard: { whenCampMode: 'lock', reasonKey: 'lockedByDadaoCamp' },
  },
  {
    skuId: 'dadao:tailgate:balcony',
    vehicle: 'dadao',
    category: 'bodyKit',
    field: 'dadao.tailgateOpen',
    value: true,
    labelKey: 'dadaoTailgateOpen',
    isDefault: false,
    compatibleWith: DADAO_COMPAT,
  },
];

const DADAO_OFFROAD_HARDWARE_OPTIONS: CatalogOption[] = [
  {
    skuId: 'dadao:snorkel:mounted',
    vehicle: 'dadao',
    category: 'offroadHardware',
    field: 'dadao.snorkel',
    value: true,
    labelKey: 'dadaoSnorkelOn',
    isDefault: true,
    compatibleWith: DADAO_COMPAT,
  },
  {
    skuId: 'dadao:snorkel:removed',
    vehicle: 'dadao',
    category: 'offroadHardware',
    field: 'dadao.snorkel',
    value: false,
    labelKey: 'dadaoSnorkelOff',
    isDefault: false,
    compatibleWith: DADAO_COMPAT,
  },
];

const SHARED_WHEEL_OPTIONS: CatalogOption[] = [
  {
    skuId: 'tire:32-at',
    category: 'wheels',
    groupKey: 'tireSpec',
    field: 'tireSpec',
    value: '32-at',
    labelKey: 'tire32At',
    isDefault: false,
    defaultFor: ['dadao'],
    compatibleWith: DUAL_VEHICLE_COMPAT,
  },
  {
    skuId: 'tire:35-mt',
    category: 'wheels',
    groupKey: 'tireSpec',
    field: 'tireSpec',
    value: '35-mt',
    labelKey: 'tire35Mt',
    isDefault: false,
    defaultFor: ['bronco'],
    compatibleWith: DUAL_VEHICLE_COMPAT,
  },
  {
    skuId: 'rim:factory-alloy',
    category: 'wheels',
    groupKey: 'rimStyle',
    field: 'rimStyle',
    value: 'factory-alloy',
    labelKey: 'rimFactoryAlloy',
    isDefault: false,
    defaultFor: ['dadao'],
    compatibleWith: DUAL_VEHICLE_COMPAT,
  },
  {
    skuId: 'rim:beadlock',
    category: 'wheels',
    groupKey: 'rimStyle',
    field: 'rimStyle',
    value: 'beadlock',
    labelKey: 'rimBeadlock',
    isDefault: false,
    defaultFor: ['bronco'],
    compatibleWith: DUAL_VEHICLE_COMPAT,
  },
];

export const CATALOG_OPTIONS: readonly CatalogOption[] = [
  ...BRONCO_PAINT_OPTIONS,
  ...BRONCO_BODY_KIT_OPTIONS,
  ...BRONCO_OFFROAD_HARDWARE_OPTIONS,
  ...DADAO_PAINT_OPTIONS,
  ...DADAO_POWERTRAIN_OPTIONS,
  ...DADAO_CHASSIS_OPTIONS,
  ...DADAO_BODY_KIT_OPTIONS,
  ...DADAO_OFFROAD_HARDWARE_OPTIONS,
  ...SHARED_WHEEL_OPTIONS,
];

const LICENSE_PLATE_CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F]/g;

function isVehicleId(value: unknown): value is VehicleId {
  return value === 'bronco' || value === 'dadao';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getDefaultPaintId(vehicle: VehicleId): string {
  return vehicle === 'dadao' ? DEFAULT_DADAO_PAINT_ID : BRONCO_PAINTS[0].id;
}

function getDefaultPlate(vehicle: VehicleId): string {
  return vehicle === 'dadao' ? DEFAULT_DADAO_PLATE : DEFAULT_BRONCO_PLATE;
}

function getPaintPaletteIds(vehicle: VehicleId): readonly string[] {
  return vehicle === 'dadao' ? DADAO_PAINT_IDS : BRONCO_PAINT_IDS;
}

export function sanitizeLicensePlate(raw: unknown, fallback: string): string {
  const source = typeof raw === 'string' ? raw : fallback;
  return source.replace(LICENSE_PLATE_CONTROL_CHARS, '').toUpperCase().slice(0, 8);
}

export function getDefaultVehicleConfig(vehicle: VehicleId = DEFAULT_VEHICLE): VehicleConfig {
  return {
    version: VEHICLE_CONFIG_VERSION,
    vehicle,
    paintId: getDefaultPaintId(vehicle),
    licensePlate: getDefaultPlate(vehicle),
    tireSpec: getDefaultTireSpec(vehicle),
    rimStyle: getDefaultRimStyle(vehicle),
    bronco: { ...DEFAULT_BRONCO_OPTIONS },
    dadao: { ...DEFAULT_DADAO_OPTIONS },
  };
}

export function readConfigField(config: VehicleConfig, field: ConfigFieldPath): string | boolean {
  switch (field) {
    case 'paintId':
      return config.paintId;
    case 'tireSpec':
      return config.tireSpec;
    case 'rimStyle':
      return config.rimStyle;
    case 'bronco.roofOff':
      return config.bronco.roofOff;
    case 'bronco.doorsOff':
      return config.bronco.doorsOff;
    case 'bronco.winch':
      return config.bronco.winch;
    case 'bronco.roofGear':
      return config.bronco.roofGear;
    case 'dadao.powertrain':
      return config.dadao.powertrain;
    case 'dadao.damper':
      return config.dadao.damper;
    case 'dadao.mobox':
      return config.dadao.mobox;
    case 'dadao.tailgateOpen':
      return config.dadao.tailgateOpen;
    case 'dadao.snorkel':
      return config.dadao.snorkel;
  }
}

function readBooleanField(
  section: Record<string, unknown> | undefined,
  key: string,
  fallback: boolean,
  adjustments: string[],
  fieldPath: string,
): boolean {
  if (!section || section[key] === undefined) {
    return fallback;
  }
  const value = section[key];
  if (typeof value === 'boolean') {
    return value;
  }
  adjustments.push(`${fieldPath}:invalidFallback`);
  return fallback;
}

function readEnumField<T extends string>(
  section: Record<string, unknown> | undefined,
  key: string,
  allowed: readonly T[],
  fallback: T,
  adjustments: string[],
  fieldPath: string,
): T {
  if (!section || section[key] === undefined) {
    return fallback;
  }
  const value = section[key];
  if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  adjustments.push(`${fieldPath}:invalidFallback`);
  return fallback;
}

function readTopLevelEnum<T extends string>(
  source: Record<string, unknown> | undefined,
  key: string,
  allowed: readonly T[],
  fallback: T,
  adjustments: string[],
): T {
  if (!source || source[key] === undefined) {
    return fallback;
  }
  const value = source[key];
  if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  adjustments.push(`${key}:invalidFallback`);
  return fallback;
}

function readSection(
  source: Record<string, unknown> | undefined,
  key: 'bronco' | 'dadao',
  adjustments: string[],
): Record<string, unknown> | undefined {
  if (!source || source[key] === undefined) {
    return undefined;
  }
  if (isRecord(source[key])) {
    return source[key];
  }
  adjustments.push(`${key}:invalidFallback`);
  return undefined;
}

export function normalizeVehicleConfig(
  raw: Partial<VehicleConfig> | null | undefined,
  fallbackVehicle: VehicleId = DEFAULT_VEHICLE,
): NormalizeResult {
  const adjustments: string[] = [];
  const source = isRecord(raw) ? raw : undefined;

  let vehicle: VehicleId;
  if (source && isVehicleId(source.vehicle)) {
    vehicle = source.vehicle;
  } else {
    vehicle = isVehicleId(fallbackVehicle) ? fallbackVehicle : DEFAULT_VEHICLE;
    if (source && source.vehicle !== undefined) {
      adjustments.push('vehicle:invalidFallback');
    }
  }

  if (source && source.version !== undefined && source.version !== VEHICLE_CONFIG_VERSION) {
    adjustments.push('version:reset');
  }

  let paintId = getDefaultPaintId(vehicle);
  if (source && source.paintId !== undefined) {
    if (typeof source.paintId === 'string' && getPaintPaletteIds(vehicle).includes(source.paintId)) {
      paintId = source.paintId;
    } else {
      adjustments.push('paintId:invalidFallback');
    }
  }

  const defaultPlate = getDefaultPlate(vehicle);
  let licensePlate = defaultPlate;
  if (source && source.licensePlate !== undefined && source.licensePlate !== null) {
    if (typeof source.licensePlate === 'string') {
      const sanitized = sanitizeLicensePlate(source.licensePlate, defaultPlate);
      if (sanitized !== source.licensePlate) {
        adjustments.push('licensePlate:sanitized');
      }
      licensePlate = sanitized;
    } else {
      adjustments.push('licensePlate:invalidFallback');
    }
  }

  const tireSpec = readTopLevelEnum(
    source,
    'tireSpec',
    TIRE_SPEC_IDS,
    getDefaultTireSpec(vehicle),
    adjustments,
  );
  const rimStyle = readTopLevelEnum(
    source,
    'rimStyle',
    RIM_STYLE_IDS,
    getDefaultRimStyle(vehicle),
    adjustments,
  );

  const rawBronco = readSection(source, 'bronco', adjustments);
  const bronco: BroncoConfigOptions = {
    roofOff: readBooleanField(rawBronco, 'roofOff', DEFAULT_BRONCO_OPTIONS.roofOff, adjustments, 'bronco.roofOff'),
    doorsOff: readBooleanField(rawBronco, 'doorsOff', DEFAULT_BRONCO_OPTIONS.doorsOff, adjustments, 'bronco.doorsOff'),
    winch: readBooleanField(rawBronco, 'winch', DEFAULT_BRONCO_OPTIONS.winch, adjustments, 'bronco.winch'),
    roofGear: readBooleanField(rawBronco, 'roofGear', DEFAULT_BRONCO_OPTIONS.roofGear, adjustments, 'bronco.roofGear'),
  };

  const rawDadao = readSection(source, 'dadao', adjustments);
  const dadao: DadaoConfigOptions = {
    powertrain: readEnumField(
      rawDadao,
      'powertrain',
      DADAO_POWERTRAIN_IDS,
      DEFAULT_DADAO_OPTIONS.powertrain,
      adjustments,
      'dadao.powertrain',
    ),
    damper: readEnumField(
      rawDadao,
      'damper',
      DADAO_DAMPER_IDS,
      DEFAULT_DADAO_OPTIONS.damper,
      adjustments,
      'dadao.damper',
    ),
    mobox: readBooleanField(rawDadao, 'mobox', DEFAULT_DADAO_OPTIONS.mobox, adjustments, 'dadao.mobox'),
    tailgateOpen: readBooleanField(
      rawDadao,
      'tailgateOpen',
      DEFAULT_DADAO_OPTIONS.tailgateOpen,
      adjustments,
      'dadao.tailgateOpen',
    ),
    snorkel: readBooleanField(rawDadao, 'snorkel', DEFAULT_DADAO_OPTIONS.snorkel, adjustments, 'dadao.snorkel'),
  };

  if (bronco.roofOff && bronco.roofGear) {
    bronco.roofGear = false;
    adjustments.push('bronco.roofGear:forcedOffForOpenRoof');
  }

  return {
    config: {
      version: VEHICLE_CONFIG_VERSION,
      vehicle,
      paintId,
      licensePlate,
      tireSpec,
      rimStyle,
      bronco,
      dadao,
    },
    adjustments,
  };
}

export function applyConfigPatch(
  config: VehicleConfig,
  field: ConfigFieldPath,
  value: string | boolean,
): VehicleConfig {
  const next: VehicleConfig = {
    ...config,
    bronco: { ...config.bronco },
    dadao: { ...config.dadao },
  };

  switch (field) {
    case 'paintId':
      next.paintId = value as string;
      break;
    case 'tireSpec':
      next.tireSpec = value as TireSpecId;
      break;
    case 'rimStyle':
      next.rimStyle = value as RimStyleId;
      break;
    case 'bronco.roofOff':
      next.bronco.roofOff = value as boolean;
      break;
    case 'bronco.doorsOff':
      next.bronco.doorsOff = value as boolean;
      break;
    case 'bronco.winch':
      next.bronco.winch = value as boolean;
      break;
    case 'bronco.roofGear':
      next.bronco.roofGear = value as boolean;
      break;
    case 'dadao.powertrain':
      next.dadao.powertrain = value as DadaoPowertrainId;
      break;
    case 'dadao.damper':
      next.dadao.damper = value as DadaoDamperModeId;
      break;
    case 'dadao.mobox':
      next.dadao.mobox = value as boolean;
      break;
    case 'dadao.tailgateOpen':
      next.dadao.tailgateOpen = value as boolean;
      break;
    case 'dadao.snorkel':
      next.dadao.snorkel = value as boolean;
      break;
  }

  return normalizeVehicleConfig(next, config.vehicle).config;
}

export function getCatalogForVehicle(vehicle: VehicleId): {
  categories: CatalogCategory[];
  optionsByCategory: Record<CatalogCategoryId, CatalogOption[]>;
} {
  const optionsByCategory: Record<CatalogCategoryId, CatalogOption[]> = {
    paint: [],
    wheels: [],
    powertrain: [],
    chassis: [],
    bodyKit: [],
    offroadHardware: [],
  };

  for (const option of CATALOG_OPTIONS) {
    if (option.compatibleWith.includes(vehicle)) {
      optionsByCategory[option.category].push(option);
    }
  }

  const categories = CATALOG_CATEGORIES.filter((category) => optionsByCategory[category.id].length > 0);

  return { categories: [...categories], optionsByCategory };
}

export function evaluateOptionAvailability(
  config: VehicleConfig,
  option: CatalogOption,
  runtimeCtx?: CatalogRuntimeContext,
): OptionAvailability {
  const selected = readConfigField(config, option.field) === option.value;

  if (!option.compatibleWith.includes(config.vehicle)) {
    return {
      skuId: option.skuId,
      status: 'locked',
      reasonKey: 'incompatibleVehicle',
      selected,
      autoStowCamp: false,
    };
  }

  for (const requirement of option.requires ?? []) {
    if (readConfigField(config, requirement.predicate.field) !== requirement.predicate.equals) {
      return {
        skuId: option.skuId,
        status: 'locked',
        reasonKey: requirement.reasonKey,
        selected,
        autoStowCamp: false,
      };
    }
  }

  for (const conflict of option.conflictsWith ?? []) {
    if (readConfigField(config, conflict.predicate.field) === conflict.predicate.equals) {
      return {
        skuId: option.skuId,
        status: 'locked',
        reasonKey: conflict.reasonKey,
        selected,
        autoStowCamp: false,
      };
    }
  }

  if (runtimeCtx?.campMode && option.runtimeGuard) {
    if (option.runtimeGuard.whenCampMode === 'lock') {
      return {
        skuId: option.skuId,
        status: 'locked',
        reasonKey: option.runtimeGuard.reasonKey,
        selected,
        autoStowCamp: false,
      };
    }
    return {
      skuId: option.skuId,
      status: 'available',
      reasonKey: option.runtimeGuard.reasonKey,
      selected,
      autoStowCamp: true,
    };
  }

  return {
    skuId: option.skuId,
    status: 'available',
    selected,
    autoStowCamp: false,
  };
}

export function isDefaultVehicleConfig(config: VehicleConfig): boolean {
  if (!isRecord(config) || config.version !== VEHICLE_CONFIG_VERSION || !isVehicleId(config.vehicle)) {
    return false;
  }
  const defaults = getDefaultVehicleConfig(config.vehicle);
  const bronco = isRecord(config.bronco) ? config.bronco : undefined;
  const dadao = isRecord(config.dadao) ? config.dadao : undefined;
  if (!bronco || !dadao) {
    return false;
  }
  return (
    config.paintId === defaults.paintId &&
    config.licensePlate === defaults.licensePlate &&
    config.tireSpec === defaults.tireSpec &&
    config.rimStyle === defaults.rimStyle &&
    bronco.roofOff === defaults.bronco.roofOff &&
    bronco.doorsOff === defaults.bronco.doorsOff &&
    bronco.winch === defaults.bronco.winch &&
    bronco.roofGear === defaults.bronco.roofGear &&
    dadao.powertrain === defaults.dadao.powertrain &&
    dadao.damper === defaults.dadao.damper &&
    dadao.mobox === defaults.dadao.mobox &&
    dadao.tailgateOpen === defaults.dadao.tailgateOpen &&
    dadao.snorkel === defaults.dadao.snorkel
  );
}
