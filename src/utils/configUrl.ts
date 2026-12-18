import {
  getDefaultVehicleConfig,
  normalizeVehicleConfig,
  VEHICLE_CONFIG_VERSION,
  type VehicleConfig,
} from '../types/catalog';
import type { VehicleId } from '../types/scene';

export const CONFIG_URL_KEYS = [
  'v', 'veh', 'p', 'pl',
  'tr', 'rm',
  'rf', 'dr', 'wn', 'rg',
  'pt', 'dm', 'mb', 'tg', 'sn',
] as const;

type ConfigUrlKey = (typeof CONFIG_URL_KEYS)[number];

const CONFIG_URL_KEY_SET: ReadonlySet<string> = new Set(CONFIG_URL_KEYS);

export interface DecodedConfigUrl {
  hasConfigParams: boolean;
  config: VehicleConfig;
  warnings: string[];
}

export function encodeConfigToSearchParams(
  config: VehicleConfig,
  options?: { alwaysIncludeVersion?: boolean },
): URLSearchParams {
  const { config: normalized } = normalizeVehicleConfig(config);
  const defaults = getDefaultVehicleConfig(normalized.vehicle);
  const entries: Array<readonly [string, string]> = [];

  if (normalized.vehicle !== 'bronco') {
    entries.push(['veh', normalized.vehicle]);
  }
  if (normalized.paintId !== defaults.paintId) {
    entries.push(['p', normalized.paintId]);
  }
  if (normalized.licensePlate !== defaults.licensePlate) {
    entries.push(['pl', normalized.licensePlate]);
  }
  if (normalized.tireSpec !== defaults.tireSpec) {
    entries.push(['tr', normalized.tireSpec]);
  }
  if (normalized.rimStyle !== defaults.rimStyle) {
    entries.push(['rm', normalized.rimStyle]);
  }

  if (normalized.vehicle === 'bronco') {
    if (normalized.bronco.roofOff === true) {
      entries.push(['rf', '1']);
    }
    if (normalized.bronco.doorsOff === true) {
      entries.push(['dr', '1']);
    }
    if (normalized.bronco.winch === false) {
      entries.push(['wn', '0']);
    }
    if (normalized.bronco.roofOff === false && normalized.bronco.roofGear === false) {
      entries.push(['rg', '0']);
    }
  } else if (normalized.vehicle === 'dadao') {
    if (normalized.dadao.powertrain !== defaults.dadao.powertrain) {
      entries.push(['pt', normalized.dadao.powertrain]);
    }
    if (normalized.dadao.damper !== defaults.dadao.damper) {
      entries.push(['dm', normalized.dadao.damper]);
    }
    if (normalized.dadao.mobox === true) {
      entries.push(['mb', '1']);
    }
    if (normalized.dadao.tailgateOpen === true) {
      entries.push(['tg', '1']);
    }
    if (normalized.dadao.snorkel === false) {
      entries.push(['sn', '0']);
    }
  }

  const params = new URLSearchParams();
  if (entries.length > 0 || options?.alwaysIncludeVersion === true) {
    params.set('v', String(VEHICLE_CONFIG_VERSION));
  }
  for (const [key, value] of entries) {
    params.set(key, value);
  }
  return params;
}

function parseSearchParams(input: string | URLSearchParams): URLSearchParams {
  if (input instanceof URLSearchParams) {
    return new URLSearchParams(input);
  }
  if (typeof input !== 'string') {
    return new URLSearchParams();
  }
  const raw = input.trim();
  if (raw.length === 0) {
    return new URLSearchParams();
  }
  const hashIndex = raw.indexOf('#');
  const withoutHash = hashIndex >= 0 ? raw.slice(0, hashIndex) : raw;
  const queryIndex = withoutHash.indexOf('?');
  if (queryIndex >= 0) {
    return new URLSearchParams(withoutHash.slice(queryIndex + 1));
  }
  if (
    withoutHash.length === 0 ||
    withoutHash.startsWith('/') ||
    withoutHash.startsWith('//') ||
    withoutHash.includes('://')
  ) {
    return new URLSearchParams();
  }
  return new URLSearchParams(withoutHash);
}

function readBooleanParam(
  params: URLSearchParams,
  key: ConfigUrlKey,
  fieldPath: string,
  warnings: string[],
): boolean | undefined {
  if (!params.has(key)) {
    return undefined;
  }
  const raw = params.get(key);
  if (raw === '1') {
    return true;
  }
  if (raw === '0') {
    return false;
  }
  warnings.push(`${fieldPath}:invalidFallback`);
  return undefined;
}

export function decodeConfigFromSearchParams(
  input: string | URLSearchParams,
): DecodedConfigUrl {
  const params = parseSearchParams(input);
  const warnings: string[] = [];

  let hasConfigParams = false;
  for (const key of CONFIG_URL_KEYS) {
    if (params.has(key)) {
      hasConfigParams = true;
      break;
    }
  }

  const rawVersion = params.get('v');
  if (rawVersion !== null && rawVersion !== String(VEHICLE_CONFIG_VERSION)) {
    warnings.push('version:unsupported');
  }

  const rawVehicle = params.get('veh');
  let vehicle: VehicleId = 'bronco';
  if (rawVehicle === 'bronco' || rawVehicle === 'dadao') {
    vehicle = rawVehicle;
  } else if (rawVehicle !== null) {
    warnings.push('vehicle:invalidFallback');
  }

  const broncoRaw: Record<string, unknown> = {};
  const dadaoRaw: Record<string, unknown> = {};

  if (vehicle === 'bronco') {
    const roofOff = readBooleanParam(params, 'rf', 'bronco.roofOff', warnings);
    if (roofOff !== undefined) {
      broncoRaw.roofOff = roofOff;
    }
    const doorsOff = readBooleanParam(params, 'dr', 'bronco.doorsOff', warnings);
    if (doorsOff !== undefined) {
      broncoRaw.doorsOff = doorsOff;
    }
    const winch = readBooleanParam(params, 'wn', 'bronco.winch', warnings);
    if (winch !== undefined) {
      broncoRaw.winch = winch;
    }
    const roofGear = readBooleanParam(params, 'rg', 'bronco.roofGear', warnings);
    if (roofGear !== undefined) {
      broncoRaw.roofGear = roofGear;
    }
    if (broncoRaw.roofOff === true && broncoRaw.roofGear === undefined) {
      broncoRaw.roofGear = false;
    }
  } else {
    const powertrain = params.get('pt');
    if (powertrain !== null) {
      dadaoRaw.powertrain = powertrain;
    }
    const damper = params.get('dm');
    if (damper !== null) {
      dadaoRaw.damper = damper;
    }
    const mobox = readBooleanParam(params, 'mb', 'dadao.mobox', warnings);
    if (mobox !== undefined) {
      dadaoRaw.mobox = mobox;
    }
    const tailgateOpen = readBooleanParam(params, 'tg', 'dadao.tailgateOpen', warnings);
    if (tailgateOpen !== undefined) {
      dadaoRaw.tailgateOpen = tailgateOpen;
    }
    const snorkel = readBooleanParam(params, 'sn', 'dadao.snorkel', warnings);
    if (snorkel !== undefined) {
      dadaoRaw.snorkel = snorkel;
    }
  }

  const rawConfig: Record<string, unknown> = {
    version: VEHICLE_CONFIG_VERSION,
    vehicle,
    bronco: broncoRaw,
    dadao: dadaoRaw,
  };
  const paintId = params.get('p');
  if (paintId !== null) {
    rawConfig.paintId = paintId;
  }
  const licensePlate = params.get('pl');
  if (licensePlate !== null) {
    rawConfig.licensePlate = licensePlate;
  }
  const tireSpec = params.get('tr');
  if (tireSpec !== null) {
    rawConfig.tireSpec = tireSpec;
  }
  const rimStyle = params.get('rm');
  if (rimStyle !== null) {
    rawConfig.rimStyle = rimStyle;
  }

  const normalized = normalizeVehicleConfig(
    rawConfig as unknown as Partial<VehicleConfig>,
    vehicle,
  );
  warnings.push(...normalized.adjustments);

  return {
    hasConfigParams,
    config: normalized.config,
    warnings,
  };
}

function resolveBaseUrl(baseHref?: string): URL {
  const windowHref =
    typeof window !== 'undefined' && window.location && typeof window.location.href === 'string'
      ? window.location.href
      : '';
  const fallback = windowHref.includes('://') ? windowHref : 'http://localhost/';
  const candidate = baseHref ?? fallback;
  try {
    return new URL(candidate, fallback);
  } catch {
    try {
      return new URL(fallback);
    } catch {
      return new URL('http://localhost/');
    }
  }
}

function buildUrlWithConfig(
  config: VehicleConfig,
  baseHref: string | undefined,
  alwaysIncludeVersion: boolean,
): string {
  const base = resolveBaseUrl(baseHref);
  const params = new URLSearchParams();

  base.searchParams.forEach((value, key) => {
    if (!CONFIG_URL_KEY_SET.has(key)) {
      params.append(key, value);
    }
  });

  const encoded = encodeConfigToSearchParams(config, { alwaysIncludeVersion });
  encoded.forEach((value, key) => {
    params.append(key, value);
  });

  base.search = params.toString();
  return base.toString();
}

export function buildShareConfigUrl(
  config: VehicleConfig,
  baseHref?: string,
): string {
  return buildUrlWithConfig(config, baseHref, true);
}

export function replaceUrlWithConfig(config: VehicleConfig): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    const { location, history } = window;
    if (!location || !history || typeof history.replaceState !== 'function') {
      return false;
    }
    const currentPath = `${location.pathname}${location.search}${location.hash}`;
    const fallbackOrigin =
      typeof location.origin === 'string' && location.origin.length > 0
        ? location.origin
        : 'http://localhost';
    const currentHref =
      typeof location.href === 'string' && location.href.length > 0
        ? location.href
        : `${fallbackOrigin}${currentPath}`;
    const nextHref = buildUrlWithConfig(config, currentHref, false);
    const nextUrl = new URL(nextHref, currentHref);
    const nextPath = `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`;

    if (nextPath === currentPath) {
      return false;
    }

    history.replaceState(history.state ?? null, '', nextPath);
    return true;
  } catch {
    return false;
  }
}

export function createDebouncedUrlSync(delayMs = 180): {
  schedule: (config: VehicleConfig) => void;
  flush: () => void;
  cancel: () => void;
} {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: VehicleConfig | undefined;

  const clearTimer = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  const cancel = (): void => {
    clearTimer();
    pending = undefined;
  };

  const flush = (): void => {
    clearTimer();
    if (pending === undefined) {
      return;
    }
    const next = pending;
    pending = undefined;
    replaceUrlWithConfig(next);
  };

  const schedule = (config: VehicleConfig): void => {
    pending = config;
    clearTimer();
    timer = setTimeout(() => {
      timer = undefined;
      const next = pending;
      pending = undefined;
      if (next !== undefined) {
        replaceUrlWithConfig(next);
      }
    }, delayMs);
  };

  return { schedule, flush, cancel };
}
