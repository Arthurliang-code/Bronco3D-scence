import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  CloudSun,
  DoorOpen,
  Eye,
  EyeOff,
  Gamepad2,
  Gauge,
  Keyboard,
  Lightbulb,
  Megaphone,
  Moon,
  Package,
  PanelBottom,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Snowflake,
  Sun,
  Sunrise,
  Sunset,
  Tent,
  Trees,
  Volume2,
  VolumeX,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import {
  BRONCO_PAINTS,
  CAMERA_PRESETS,
  DADAO_DAMPERS,
  DADAO_MODES,
  DADAO_MODE_MAP,
  DADAO_PAINTS,
  DADAO_POWERTRAINS,
  GOAT_MODES,
  GOAT_MODE_MAP,
  TIME_PRESETS,
  type BiomeTarget,
  type CameraPresetId,
  type DadaoDamperModeId,
  type DadaoModeId,
  type DadaoPowertrainId,
  type DriveMode,
  type GoatModeId,
  type PhotoAspect,
  type SceneSnapshot,
  type TimePresetId,
  type VehicleId,
} from '../types/scene';
import type { InputControlMode } from '../utils/deviceInput';
import { getMessages, type I18nDict, type Locale } from '../utils/i18n';
import {
  ConfiguratorPanel,
  type CardActionState,
  type ShareActionState,
} from './ConfiguratorPanel';
import type { VehicleConfig } from '../types/catalog';

interface ControlDockProps {
  locale: Locale;
  onToggleLocale: () => void;
  snapshot: SceneSnapshot;
  collapsed: boolean;
  photoUiHidden: boolean;
  inputControlMode: InputControlMode;
  onToggleCollapse: () => void;
  onTogglePhotoUiHidden: () => void;
  onSelectBiome: (target: BiomeTarget) => void;
  onSelectVehicle: (id: VehicleId) => void;
  onSelectPaint: (paintId: string) => void;
  onSelectCamera: (preset: CameraPresetId) => void;
  onSelectDriveMode: (mode: DriveMode) => void;
  onSelectInputControlMode: (mode: InputControlMode) => void;
  onSelectGoatMode: (mode: GoatModeId) => void;
  onSelectDadaoMode: (mode: DadaoModeId) => void;
  onToggleCrawlControl: () => void;
  onToggleTankTurn: () => void;
  onSelectDadaoPowertrain: (pt: DadaoPowertrainId) => void;
  onSelectDadaoDamper: (damper: DadaoDamperModeId) => void;
  onToggleDadaoMobox: () => void;
  onToggleDadaoTailgate: () => void;
  onToggleDadaoSnorkel: () => void;
  onToggleCruise: () => void;
  onToggleCamp: () => void;
  onTriggerHorn: () => void;
  onToggleLights: () => void;
  onToggleWeather: () => void;
  onToggleAudio: () => void;
  onSetTimeOfDay: (hour: number) => void;
  onToggleRoof: () => void;
  onToggleDoors: () => void;
  onChangeLicensePlate: (text: string) => void;
  onSetPhotoMode: (active: boolean) => void;
  onTogglePhotoFrozen: () => void;
  onChangeCameraFov: (fov: number) => void;
  onCaptureScreenshot: (aspect: PhotoAspect) => void;
  onOpenGuide: () => void;
  shareState: ShareActionState;
  shareFallbackUrl?: string | null;
  cardState: CardActionState;
  onPatchConfig: (patch: Partial<VehicleConfig>) => void;
  onResetConfig: () => void;
  onShareConfig: () => void;
  onExportConfigCard: () => void;
  onStartTestDrive: () => void;
  onCancelTestDrive: () => void;
  onActiveTabChange?: (tab: DockTabId) => void;
}

export type DockTabId = 'drive' | 'configurator' | 'vehicle' | 'time';

const DOCK_TAB_IDS: DockTabId[] = ['drive', 'configurator', 'vehicle', 'time'];

const PHOTO_ASPECT_IDS: PhotoAspect[] = ['full', '16:9', '21:9'];

const BIOME_IDS: BiomeTarget[] = ['desert', 'forest', 'snow'];

const DADAO_POWERTRAIN_IDS: DadaoPowertrainId[] = DADAO_POWERTRAINS.map((pt) => pt.id);

const DADAO_DAMPER_IDS: DadaoDamperModeId[] = DADAO_DAMPERS.map((damper) => damper.id);

const IMPACT_WINDOW_MS = 1500;

const BIOME_ACCENT: Record<BiomeTarget, string> = {
  desert: '#d94e28',
  forest: '#52a67c',
  snow: '#7ec8f2',
};

const BIOME_ACTIVE_CHIP: Record<BiomeTarget, string> = {
  desert: 'bg-[#2b2319] text-[#f9d1a0] border-[#d94e28]/45',
  forest: 'bg-[#1a2924] text-[#a9e4c5] border-[#52a67c]/45',
  snow: 'bg-[#1a2833] text-[#7ec8f2] border-[#7ec8f2]/45',
};

function formatHour(timeOfDay: number): string {
  const wrapped = ((timeOfDay % 24) + 24) % 24;
  const totalMinutes = Math.round(wrapped * 60) % (24 * 60);
  const hh = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function getTimePhaseId(timeOfDay: number): TimePresetId {
  if (timeOfDay >= 5.2 && timeOfDay < 8.0) return 'dawn';
  if (timeOfDay >= 8.0 && timeOfDay < 16.8) return 'day';
  if (timeOfDay >= 16.8 && timeOfDay < 19.6) return 'sunset';
  return 'night';
}

function resolveBiomeWeights(snapshot: SceneSnapshot) {
  if (snapshot.biomeWeights) return snapshot.biomeWeights;
  const forest = snapshot.biomeProgress;
  return { desert: 1 - forest, forest, snow: 0 };
}

function dominantBiome(weights: { desert: number; forest: number; snow: number }): BiomeTarget {
  if (weights.snow >= weights.desert && weights.snow >= weights.forest) return 'snow';
  if (weights.forest >= weights.desert) return 'forest';
  return 'desert';
}

function TimePresetIcon({ id }: { id: TimePresetId }) {
  switch (id) {
    case 'dawn':
      return <Sunrise className="w-3 h-3" aria-hidden="true" />;
    case 'day':
      return <Sun className="w-3 h-3" aria-hidden="true" />;
    case 'sunset':
      return <Sunset className="w-3 h-3" aria-hidden="true" />;
    case 'night':
      return <Moon className="w-3 h-3" aria-hidden="true" />;
  }
}

function BiomeIcon({ id, className }: { id: BiomeTarget; className?: string }) {
  if (id === 'forest') return <Trees className={className ?? 'w-4 h-4'} aria-hidden="true" />;
  if (id === 'snow') return <Snowflake className={className ?? 'w-4 h-4'} aria-hidden="true" />;
  return <Sun className={className ?? 'w-4 h-4'} aria-hidden="true" />;
}

// ============================================================================
// TOP HUD — Status (left) vs Telemetry + Utility (right)
// ============================================================================

const BrandLockup = memo(function BrandLockup({
  title,
  vehicleName,
  accentHex,
  contextLine,
}: {
  title: string;
  vehicleName: string;
  accentHex: string;
  contextLine: string;
}) {
  return (
    <header className="flex flex-col gap-0.5 min-w-0 max-w-full sm:max-w-[min(460px,50vw)]">
      <h1 className="font-display text-[15px] sm:text-[22px] font-bold tracking-[0.03em] text-[#f7f4ee] leading-tight drop-shadow-[0_2px_8px_rgba(0,0,0,0.55)] truncate">
        {title}
      </h1>
      <p className="text-[11px] sm:text-xs font-medium text-[#e8e3d9]/85 tracking-[0.02em] drop-shadow-[0_1px_6px_rgba(0,0,0,0.65)] truncate">
        <span style={{ color: accentHex }}>{vehicleName}</span>
        <span aria-hidden="true"> · </span>
        {contextLine}
      </p>
    </header>
  );
});

const TelemetryPill = memo(function TelemetryPill({
  msg,
  speedKmh,
  pitchDeg,
  rollDeg,
  vehicle,
  goatMode,
  dadaoMode,
  crawlControl,
  tankTurn,
  powertrainLabel,
}: {
  msg: I18nDict;
  speedKmh: number;
  pitchDeg: number;
  rollDeg: number;
  vehicle: VehicleId;
  goatMode: GoatModeId;
  dadaoMode: DadaoModeId;
  crawlControl: boolean;
  tankTurn: boolean;
  powertrainLabel: string | null;
}) {
  const isDadao = vehicle === 'dadao';
  const pitchSign = pitchDeg > 0 ? '+' : '';
  const rollSign = rollDeg > 0 ? '+' : '';
  return (
    <div className="rounded-xl bg-[#111418]/[0.94] border border-white/12 px-2.5 sm:px-3.5 py-1.5 sm:py-2 shadow-[0_10px_28px_rgba(0,0,0,0.45)] flex flex-wrap items-center gap-x-2.5 sm:gap-x-3 gap-y-1 max-w-full">
      <div className="flex items-baseline gap-1 shrink-0">
        <span className="font-mono-nums text-base sm:text-lg font-bold leading-none text-[#f7f4ee]">
          {speedKmh}
        </span>
        <span className="text-[10px] font-medium uppercase tracking-wider text-[#9ea4ab]">
          {msg.telemetry.speedUnit}
        </span>
      </div>

      <span className="h-4 w-px bg-white/12 shrink-0" aria-hidden="true" />

      <div className="flex items-center gap-2 sm:gap-2.5 text-[10px] sm:text-[11px] font-mono-nums text-[#d6d2c8] shrink-0">
        <span title={msg.telemetry.pitchTitle}>
          <span className="text-[#8e959c] mr-1">{msg.telemetry.pitchLabel}</span>
          {pitchSign}
          {pitchDeg}°
        </span>
        <span title={msg.telemetry.rollTitle}>
          <span className="text-[#8e959c] mr-1">{msg.telemetry.rollLabel}</span>
          {rollSign}
          {rollDeg}°
        </span>
      </div>

      <span className="h-4 w-px bg-white/12 shrink-0" aria-hidden="true" />

      <div className="flex items-center gap-1 shrink-0" data-telemetry-mode-badges>
        {isDadao ? (
          <>
            <span
              className="font-mono-nums text-[10px] sm:text-[11px] font-bold tracking-[0.04em] px-1.5 py-0.5 rounded bg-white/6 whitespace-nowrap"
              style={{ color: DADAO_MODE_MAP[dadaoMode].accentHex }}
            >
              ATS · {msg.drive.dadaoModes[dadaoMode].badge}
            </span>
            {crawlControl && (
              <span className="text-[10px] font-bold tracking-[0.04em] px-1.5 py-0.5 rounded bg-[#163129] text-[#6ee7b7] border border-[#34d399]/40 whitespace-nowrap">
                {msg.telemetry.crawlBadge}
              </span>
            )}
            {tankTurn && (
              <span className="text-[10px] font-bold tracking-[0.04em] px-1.5 py-0.5 rounded bg-[#312212] text-[#fcd34d] border border-[#f59e0b]/45 whitespace-nowrap">
                {msg.telemetry.tankTurnBadge}
              </span>
            )}
          </>
        ) : (
          <span
            className="font-mono-nums text-[10px] sm:text-[11px] font-bold tracking-[0.04em] px-1.5 py-0.5 rounded bg-white/6 whitespace-nowrap"
            style={{ color: GOAT_MODE_MAP[goatMode].accentHex }}
          >
            G.O.A.T. · {msg.drive.goatModes[goatMode].badge}
          </span>
        )}
        {powertrainLabel && (
          <span className="text-[10px] font-semibold tracking-[0.02em] px-1.5 py-0.5 rounded bg-white/6 text-[#c9ced4] whitespace-nowrap">
            {powertrainLabel}
          </span>
        )}
      </div>
    </div>
  );
});

const UtilityStrip = memo(function UtilityStrip({
  msg,
  locale,
  accentRing,
  onToggleLocale,
  onEnterPhotoMode,
  onOpenGuide,
}: {
  msg: I18nDict;
  locale: Locale;
  accentRing: string;
  onToggleLocale: () => void;
  onEnterPhotoMode: () => void;
  onOpenGuide: () => void;
}) {
  return (
    <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        data-locale-toggle
        onClick={onToggleLocale}
        title={msg.localeToggle.switchToTitle}
        aria-label={msg.localeToggle.ariaLabel}
        className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold border border-white/12 bg-[#111418]/[0.94] hover:bg-[#1f242a] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
      >
        <span className={locale === 'zh' ? 'text-[#f7f4ee]' : 'text-[#848a91]'}>中</span>
        <span className="text-white/25">/</span>
        <span className={locale === 'en' ? 'text-[#f7f4ee]' : 'text-[#848a91]'}>EN</span>
      </button>

      <button
        type="button"
        onClick={onEnterPhotoMode}
        title={msg.toggles.photoTitle}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-white/14 bg-[#111418]/[0.94] hover:bg-[#1f242a] text-[#f7f4ee] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
      >
        <Camera className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{msg.toggles.photo}</span>
      </button>

      <button
        type="button"
        onClick={onOpenGuide}
        title={msg.toggles.guideTitle}
        aria-label={msg.toggles.guideAria}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-white/12 bg-[#111418]/[0.94] hover:bg-[#1f242a] text-[#d6d2c8] hover:text-[#f7f4ee] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
      >
        <CircleHelp className="w-3.5 h-3.5 text-[#e88a3a]" aria-hidden="true" />
        <span>{msg.toggles.guide}</span>
      </button>
    </div>
  );
});

const HudAlerts = memo(function HudAlerts({
  msg,
  impactVisible,
  impactLabel,
  impactIntensity,
  impactOpacity,
  showKeyHints,
  campLabel,
}: {
  msg: I18nDict;
  impactVisible: boolean;
  impactLabel: string;
  impactIntensity: number;
  impactOpacity: number;
  showKeyHints: boolean;
  campLabel: string | null;
}) {
  return (
    <>
      {impactVisible && (
        <div
          className="rounded-lg bg-[#1a1210]/[0.94] border border-[#d94e28]/45 px-2.5 py-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.4)] min-w-[148px] max-w-[220px]"
          style={{ opacity: impactOpacity }}
          aria-live="polite"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold tracking-[0.08em] text-[#f5c792]">
              {impactLabel}
            </span>
            <span className="font-mono-nums text-[10px] text-[#e88a3a]">{impactIntensity}%</span>
          </div>
          <div className="mt-1 h-1 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#d94e28] transition-[width] duration-100"
              style={{ width: `${impactIntensity}%` }}
            />
          </div>
        </div>
      )}

      {showKeyHints && (
        <div className="rounded-lg bg-[#111418]/[0.94] border border-white/10 px-2.5 py-1 text-[11px] text-[#c8ccd1] flex items-center gap-2 shadow-[0_6px_18px_rgba(0,0,0,0.38)]">
          <span className="font-mono-nums font-semibold text-[#f7f4ee]">WASD</span>
          <span className="text-[#8f969d]">{msg.hints.keyDrive}</span>
          <span className="text-white/15" aria-hidden="true">
            ·
          </span>
          <span className="font-mono-nums font-semibold text-[#f7f4ee]">Shift</span>
          <span className="text-[#8f969d]">{msg.hints.keyDrift}</span>
          <span className="text-white/15" aria-hidden="true">
            ·
          </span>
          <span className="font-mono-nums font-semibold text-[#f7f4ee]">B</span>
          <span className="text-[#8f969d]">{msg.hints.keyHorn}</span>
        </div>
      )}

      {campLabel && (
        <div className="rounded-lg bg-[#1c1813]/[0.94] border border-[#d99c4a]/35 px-2.5 py-1 text-[11px] font-medium text-[#f5cca0] shadow-[0_6px_18px_rgba(0,0,0,0.38)]">
          {campLabel}
        </div>
      )}
    </>
  );
});

// ============================================================================
// DOCK LAYER 1 — Single source of truth: Vehicle + Terrain + Function Tabs
// ============================================================================

const VehicleSelector = memo(function VehicleSelector({
  msg,
  activeVehicle,
  compact,
  accentRing,
  onSelectVehicle,
}: {
  msg: I18nDict;
  activeVehicle: VehicleId;
  compact: boolean;
  accentRing: string;
  onSelectVehicle: (id: VehicleId) => void;
}) {
  return (
    <div
      className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/10 shrink-0"
      role="group"
      aria-label={msg.brand.vehicleSwitcherAria}
    >
      {(['bronco', 'dadao'] as const).map((vehicleId) => {
        const active = activeVehicle === vehicleId;
        const labels = msg.brand.vehicleButton[vehicleId];
        return (
          <button
            key={vehicleId}
            type="button"
            data-vehicle-option={vehicleId}
            onClick={() => onSelectVehicle(vehicleId)}
            aria-pressed={active}
            className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
              active ? 'bg-[#d94e28] text-[#faf7f2]' : 'text-[#a3a7ad] hover:text-[#f0ede6]'
            }`}
          >
            {compact ? labels.compact : labels.full}
          </button>
        );
      })}
    </div>
  );
});

const TerrainSelector = memo(function TerrainSelector({
  msg,
  targetBiome,
  isTransferring,
  progress,
  compact,
  fullWidth,
  accentRing,
  onSelectBiome,
}: {
  msg: I18nDict;
  targetBiome: BiomeTarget;
  isTransferring: boolean;
  progress: number;
  compact: boolean;
  fullWidth: boolean;
  accentRing: string;
  onSelectBiome: (target: BiomeTarget) => void;
}) {
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  return (
    <div className={`relative ${fullWidth ? 'w-full' : ''}`}>
      <div
        className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/10"
        role="group"
        aria-label={msg.biomes.selectorAria}
      >
        {BIOME_IDS.map((biomeId) => {
          const active = targetBiome === biomeId;
          const fullLabel = msg.biomes.label[biomeId];
          const label = compact ? msg.biomes.short[biomeId] : fullLabel;
          return (
            <button
              key={biomeId}
              type="button"
              data-biome-option={biomeId}
              onClick={() => onSelectBiome(biomeId)}
              aria-pressed={active}
              title={
                isTransferring && active
                  ? msg.biomes.transferringTo(fullLabel)
                  : `${msg.biomes.transferTo(fullLabel)} · ${msg.biomes.spaceHint}`
              }
              className={`${fullWidth ? 'flex-1' : ''} inline-flex items-center justify-center gap-1 px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                active
                  ? BIOME_ACTIVE_CHIP[biomeId]
                  : 'text-[#a3a7ad] hover:text-[#f0ede6] border-transparent'
              }`}
            >
              <BiomeIcon id={biomeId} className="w-3 h-3" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {isTransferring && (
        <span
          className="pointer-events-none absolute left-1 right-1 bottom-0 h-[2px] rounded-full bg-white/10 overflow-hidden"
          aria-hidden="true"
        >
          <span
            className="block h-full rounded-full transition-[width] duration-200"
            style={{
              width: `${pct}%`,
              backgroundColor: BIOME_ACCENT[targetBiome],
              boxShadow: `0 0 8px ${BIOME_ACCENT[targetBiome]}`,
            }}
          />
        </span>
      )}
    </div>
  );
});

const DockTabs = memo(function DockTabs({
  msg,
  activeTab,
  compact,
  accentRing,
  onSelectTab,
}: {
  msg: I18nDict;
  activeTab: DockTabId;
  compact: boolean;
  accentRing: string;
  onSelectTab: (tab: DockTabId) => void;
}) {
  return (
    <div
      className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/10 shrink-0"
      role="tablist"
      aria-label={msg.tabs.ariaLabel}
    >
      {DOCK_TAB_IDS.map((tabId) => {
        const active = activeTab === tabId;
        const label = compact
          ? tabId === 'vehicle'
            ? msg.tabs.vehicleCompact
            : tabId === 'time'
              ? msg.tabs.timeCompact
              : msg.tabs[tabId]
          : msg.tabs[tabId];
        return (
          <button
            key={tabId}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelectTab(tabId)}
            className={`${
              compact ? 'px-1.5' : 'px-2 sm:px-2.5'
            } py-1 text-[11px] sm:text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
              active ? 'bg-[#2a3036] text-[#f7f4ee]' : 'text-[#8f959d] hover:text-[#e6e2d8]'
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
});

// ============================================================================
// DOCK LAYER 2 — Contextual Panels
// ============================================================================

const DrivePanel = memo(function DrivePanel({
  msg,
  vehicle,
  driveMode,
  inputControlMode,
  goatMode,
  dadaoMode,
  crawlControl,
  tankTurn,
  inline,
  showGroupLabels,
  accentRing,
  onSelectDriveMode,
  onSelectInputControlMode,
  onSelectGoatMode,
  onSelectDadaoMode,
  onToggleCrawlControl,
  onToggleTankTurn,
  onTriggerHorn,
}: {
  msg: I18nDict;
  vehicle: VehicleId;
  driveMode: DriveMode;
  inputControlMode: InputControlMode;
  goatMode: GoatModeId;
  dadaoMode: DadaoModeId;
  crawlControl: boolean;
  tankTurn: boolean;
  inline: boolean;
  showGroupLabels: boolean;
  accentRing: string;
  onSelectDriveMode: (mode: DriveMode) => void;
  onSelectInputControlMode: (mode: InputControlMode) => void;
  onSelectGoatMode: (mode: GoatModeId) => void;
  onSelectDadaoMode: (mode: DadaoModeId) => void;
  onToggleCrawlControl: () => void;
  onToggleTankTurn: () => void;
  onTriggerHorn: () => void;
}) {
  const isDadao = vehicle === 'dadao';
  const systemAccent = isDadao
    ? DADAO_MODE_MAP[dadaoMode].accentHex
    : GOAT_MODE_MAP[goatMode].accentHex;
  return (
    <div
      className={`flex ${
        inline ? 'flex-row flex-wrap items-center gap-x-3 gap-y-1.5' : 'flex-col gap-2'
      }`}
    >
      {/* Group A — Core Driving */}
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label={msg.drive.coreGroupLabel}
      >
        <span
          className={`${
            showGroupLabels ? 'inline' : 'hidden'
          } text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8e959c] whitespace-nowrap shrink-0`}
        >
          {msg.drive.coreGroupLabel}
        </span>

        <div
          className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 shrink-0"
          role="group"
          aria-label={msg.drive.modeAria}
        >
          {(['autopilot', 'manual'] as const).map((mode) => {
            const active = driveMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onSelectDriveMode(mode)}
                aria-pressed={active}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                  active
                    ? mode === 'manual'
                      ? 'bg-[#d94e28] text-[#faf7f2]'
                      : 'bg-[#2a3036] text-[#f7f4ee]'
                    : 'text-[#a3a7ad] hover:text-[#f0ede6]'
                }`}
              >
                {msg.drive.mode[mode]}
              </button>
            );
          })}
        </div>

        <div
          className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 shrink-0"
          role="group"
          aria-label={msg.drive.inputAria}
        >
          {(
            [
              { id: 'keyboard', label: msg.drive.inputKeys, Icon: Keyboard },
              { id: 'virtual', label: msg.drive.inputPad, Icon: Gamepad2 },
            ] as const
          ).map((mode) => {
            const active = inputControlMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => onSelectInputControlMode(mode.id)}
                aria-pressed={active}
                title={msg.drive.inputToggleTitle}
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                  active ? 'bg-[#2a3036] text-[#f7f4ee]' : 'text-[#a3a7ad] hover:text-[#f0ede6]'
                }`}
              >
                <mode.Icon className="w-3 h-3" aria-hidden="true" />
                {mode.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onTriggerHorn}
          title={msg.drive.hornTitle}
          aria-label={msg.drive.hornAria}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee] hover:bg-[#22272c] active:bg-[#2d3339] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
        >
          <Megaphone className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{msg.drive.hornLabel}</span>
        </button>
      </div>

      <span
        className={`${inline ? 'block' : 'hidden'} h-5 w-px bg-white/12 shrink-0`}
        aria-hidden="true"
      />

      {/* Group B — Vehicle-Exclusive Off-Road System */}
      <div
        className="flex flex-wrap items-center gap-1.5"
        data-drive-system={isDadao ? 'ats' : 'goat'}
        role="group"
        aria-label={isDadao ? msg.drive.atsAria : msg.drive.goatAria}
      >
        <span
          className="text-[10px] sm:text-[11px] font-mono-nums font-bold tracking-[0.04em] whitespace-nowrap shrink-0"
          style={{ color: systemAccent }}
        >
          {isDadao ? msg.drive.atsLabel : msg.drive.goatLabel}
        </span>

        {isDadao ? (
          <>
            <div className="flex flex-wrap items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 max-w-full">
              {DADAO_MODES.map((mode) => {
                const active = dadaoMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    data-dadao-mode={mode.id}
                    onClick={() => onSelectDadaoMode(mode.id)}
                    aria-pressed={active}
                    className={`px-2 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                      active
                        ? 'bg-[#252b31] text-[#faf7f2]'
                        : 'text-[#a3a7ad] hover:text-[#f0ede6] border-transparent'
                    }`}
                    style={active ? { borderColor: `${mode.accentHex}75`, color: mode.accentHex } : undefined}
                  >
                    {msg.drive.dadaoModes[mode.id].label}
                  </button>
                );
              })}
            </div>

            <span className="hidden sm:block h-4 w-px bg-white/12 shrink-0" aria-hidden="true" />

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-dadao-assist="crawl"
                onClick={onToggleCrawlControl}
                aria-pressed={crawlControl}
                title={msg.drive.crawlTitle}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                  crawlControl
                    ? 'bg-[#162d25] border-[#34d399]/60 text-[#86efac]'
                    : 'bg-[#0d0f12] border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee] hover:bg-[#1e2329]'
                }`}
              >
                <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{msg.drive.crawlLabel}</span>
              </button>

              <button
                type="button"
                data-dadao-assist="tank-turn"
                onClick={onToggleTankTurn}
                aria-pressed={tankTurn}
                title={msg.drive.tankTurnTitle}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                  tankTurn
                    ? 'bg-[#2e2112] border-[#f59e0b]/65 text-[#fde1a6]'
                    : 'bg-[#0d0f12] border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee] hover:bg-[#1e2329]'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{msg.drive.tankTurnLabel}</span>
              </button>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 shrink-0">
            {GOAT_MODES.map((mode) => {
              const active = goatMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  data-goat-mode={mode.id}
                  onClick={() => onSelectGoatMode(mode.id)}
                  aria-pressed={active}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                    active
                      ? 'bg-[#252b31] text-[#faf7f2]'
                      : 'text-[#a3a7ad] hover:text-[#f0ede6] border-transparent'
                  }`}
                  style={active ? { borderColor: `${mode.accentHex}75`, color: mode.accentHex } : undefined}
                >
                  {msg.drive.goatModes[mode.id].label}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
});

const VehiclePanel = memo(function VehiclePanel({
  msg,
  vehicle,
  paintId,
  roofOff,
  doorsOff,
  dadaoPowertrain,
  dadaoDamper,
  dadaoMobox,
  dadaoTailgateOpen,
  dadaoSnorkel,
  licensePlate,
  compact,
  dense,
  accentRing,
  onSelectPaint,
  onToggleRoof,
  onToggleDoors,
  onSelectDadaoPowertrain,
  onSelectDadaoDamper,
  onToggleDadaoMobox,
  onToggleDadaoTailgate,
  onToggleDadaoSnorkel,
  onChangeLicensePlate,
  onOpenConfigurator,
}: {
  msg: I18nDict;
  vehicle: VehicleId;
  paintId: string;
  roofOff: boolean;
  doorsOff: boolean;
  dadaoPowertrain: DadaoPowertrainId;
  dadaoDamper: DadaoDamperModeId;
  dadaoMobox: boolean;
  dadaoTailgateOpen: boolean;
  dadaoSnorkel: boolean;
  licensePlate: string;
  compact: boolean;
  dense: boolean;
  accentRing: string;
  onSelectPaint: (paintId: string) => void;
  onToggleRoof: () => void;
  onToggleDoors: () => void;
  onSelectDadaoPowertrain: (pt: DadaoPowertrainId) => void;
  onSelectDadaoDamper: (damper: DadaoDamperModeId) => void;
  onToggleDadaoMobox: () => void;
  onToggleDadaoTailgate: () => void;
  onToggleDadaoSnorkel: () => void;
  onChangeLicensePlate: (text: string) => void;
  onOpenConfigurator: () => void;
}) {
  const isDadao = vehicle === 'dadao';
  const paints = isDadao ? DADAO_PAINTS : BRONCO_PAINTS;
  const activePaint = paints.find((paint) => paint.id === paintId);
  const activePaintName = activePaint
    ? (msg.garage.paintNames[activePaint.id] ?? activePaint.name)
    : '';

  const chipClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
      active
        ? 'bg-[#2b2319] border-[#e88a3a]/50 text-[#f9d1a0]'
        : 'bg-transparent border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee]'
    }`;

  return (
    <div
      className={`flex ${
        dense ? 'flex-wrap items-center gap-x-3 gap-y-1' : 'flex-col gap-2'
      }`}
    >
      {/* Row A — Official paints + visible active paint name */}
      <div
        className={dense ? 'contents' : 'flex flex-wrap items-center gap-2'}
        role="group"
        aria-label={msg.garage.paintAria}
      >
        <span className="text-[11px] font-medium text-[#a5a8ad] whitespace-nowrap shrink-0">
          {msg.garage.paintLabel}
        </span>
        {paints.map((paint) => {
          const active = paintId === paint.id;
          const localizedPaintName = msg.garage.paintNames[paint.id] ?? paint.name;
          return (
            <button
              key={paint.id}
              type="button"
              title={localizedPaintName}
              aria-label={msg.garage.selectPaintAria(localizedPaintName)}
              aria-pressed={active}
              onClick={() => onSelectPaint(paint.id)}
              className={`w-5 h-5 rounded-full cursor-pointer transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f7f4ee] ${
                active
                  ? 'ring-2 ring-[#f7f4ee] ring-offset-2 ring-offset-[#111418] scale-105'
                  : 'border border-white/25 hover:scale-105'
              }`}
              style={{ backgroundColor: paint.hex }}
            />
          );
        })}
        <span className="text-xs font-semibold text-[#f3eee5] whitespace-nowrap shrink-0">
          {activePaintName}
        </span>
      </div>

      {/* Row B — Vehicle-specific factory equipment + license plate */}
      <div
        className={dense ? 'contents' : 'flex flex-wrap items-center gap-x-3 gap-y-2'}
      >
        {isDadao ? (
          <>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#8e959c] whitespace-nowrap">
                {msg.garage.dadaoPowertrain.label}
              </span>
              <div
                className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 shrink-0"
                role="group"
                aria-label={msg.garage.dadaoPowertrain.aria}
              >
                {DADAO_POWERTRAIN_IDS.map((ptId) => {
                  const active = dadaoPowertrain === ptId;
                  const labels = msg.garage.dadaoPowertrain.options[ptId];
                  return (
                    <button
                      key={ptId}
                      type="button"
                      data-dadao-powertrain={ptId}
                      onClick={() => onSelectDadaoPowertrain(ptId)}
                      aria-pressed={active}
                      className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                        active ? 'bg-[#2a3036] text-[#f7f4ee]' : 'text-[#a3a7ad] hover:text-[#f0ede6]'
                      }`}
                    >
                      {compact ? labels.compact : labels.full}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#8e959c] whitespace-nowrap hidden md:inline">
                {msg.garage.dadaoDamper.label}
              </span>
              <SlidersHorizontal
                className="w-3.5 h-3.5 text-[#8e959c] md:hidden shrink-0"
                aria-hidden="true"
              />
              <div
                className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 shrink-0"
                role="group"
                aria-label={msg.garage.dadaoDamper.aria}
              >
                {DADAO_DAMPER_IDS.map((damperId) => {
                  const active = dadaoDamper === damperId;
                  return (
                    <button
                      key={damperId}
                      type="button"
                      data-dadao-damper={damperId}
                      onClick={() => onSelectDadaoDamper(damperId)}
                      aria-pressed={active}
                      className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                        active ? 'bg-[#2a3036] text-[#f7f4ee]' : 'text-[#a3a7ad] hover:text-[#f0ede6]'
                      }`}
                    >
                      {msg.garage.dadaoDamper.options[damperId]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#8e959c] whitespace-nowrap hidden xl:inline">
                {msg.garage.dadaoKitLabel}
              </span>

              <button
                type="button"
                data-dadao-config="mobox"
                onClick={onToggleDadaoMobox}
                aria-pressed={dadaoMobox}
                title={dadaoMobox ? msg.garage.dadaoMobox.titleOn : msg.garage.dadaoMobox.titleOff}
                className={chipClass(dadaoMobox)}
              >
                <Package className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {dadaoMobox ? msg.garage.dadaoMobox.on : msg.garage.dadaoMobox.off}
                </span>
              </button>

              <button
                type="button"
                data-dadao-config="tailgate"
                onClick={onToggleDadaoTailgate}
                aria-pressed={dadaoTailgateOpen}
                title={
                  dadaoTailgateOpen
                    ? msg.garage.dadaoTailgate.titleOn
                    : msg.garage.dadaoTailgate.titleOff
                }
                className={chipClass(dadaoTailgateOpen)}
              >
                <PanelBottom className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {dadaoTailgateOpen
                    ? msg.garage.dadaoTailgate.on
                    : msg.garage.dadaoTailgate.off}
                </span>
              </button>

              <button
                type="button"
                data-dadao-config="snorkel"
                onClick={onToggleDadaoSnorkel}
                aria-pressed={dadaoSnorkel}
                title={
                  dadaoSnorkel ? msg.garage.dadaoSnorkel.titleOn : msg.garage.dadaoSnorkel.titleOff
                }
                className={chipClass(dadaoSnorkel)}
              >
                <Waves className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {dadaoSnorkel ? msg.garage.dadaoSnorkel.on : msg.garage.dadaoSnorkel.off}
                </span>
              </button>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleRoof}
              aria-pressed={roofOff}
              title={roofOff ? msg.garage.broncoRoof.titleOn : msg.garage.broncoRoof.titleOff}
              className={chipClass(roofOff)}
            >
              <Wind className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{roofOff ? msg.garage.broncoRoof.on : msg.garage.broncoRoof.off}</span>
            </button>

            <button
              type="button"
              onClick={onToggleDoors}
              aria-pressed={doorsOff}
              title={doorsOff ? msg.garage.broncoDoors.titleOn : msg.garage.broncoDoors.titleOff}
              className={chipClass(doorsOff)}
            >
              <DoorOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{doorsOff ? msg.garage.broncoDoors.on : msg.garage.broncoDoors.off}</span>
            </button>
          </div>
        )}

        <label className="inline-flex items-center gap-1.5 pl-2 pr-1.5 py-0.5 rounded-lg bg-[#0d0f12] border border-white/10 focus-within:border-[#e88a3a]/70 shrink-0">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8e9399] select-none">
            {msg.garage.plateLabel}
          </span>
          <input
            type="text"
            value={licensePlate}
            maxLength={8}
            placeholder={isDadao ? 'JMC DAO' : 'BRN 066'}
            aria-label={msg.garage.plateAria}
            onChange={(e) => onChangeLicensePlate(e.target.value)}
            className="font-mono-nums w-[74px] bg-transparent text-xs font-semibold uppercase tracking-[0.06em] text-[#f3eee5] placeholder:text-[#5c6168] focus:outline-none"
          />
        </label>

        <button
          type="button"
          data-open-configurator
          onClick={onOpenConfigurator}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border border-white/10 text-[#d6d2c8] hover:text-[#f7f4ee] hover:bg-[#1f242a] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{msg.configurator.openInConfigurator}</span>
        </button>
      </div>
    </div>
  );
});

const TimePanel = memo(function TimePanel({
  msg,
  timeOfDay,
  accentRing,
  onSetTimeOfDay,
}: {
  msg: I18nDict;
  timeOfDay: number;
  accentRing: string;
  onSetTimeOfDay: (hour: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <span className="font-mono-nums text-sm font-semibold text-[#f3eee5] w-11 shrink-0">
        {formatHour(timeOfDay)}
      </span>
      <input
        type="range"
        min={0}
        max={23.95}
        step={0.05}
        value={timeOfDay}
        onChange={(e) => onSetTimeOfDay(Number(e.target.value))}
        aria-label={msg.time.sliderAria}
        className={`time-slider flex-1 min-w-[120px] max-w-[260px] h-5 focus-visible:outline-none focus-visible:ring-2 ${accentRing} rounded`}
      />
      <div
        className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 shrink-0"
        role="group"
        aria-label={msg.time.presetsAria}
      >
        {TIME_PRESETS.map((preset) => {
          const active = Math.abs(timeOfDay - preset.hour) < 0.75;
          const label = msg.time.preset[preset.id];
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSetTimeOfDay(preset.hour)}
              aria-pressed={active}
              title={msg.time.presetTitle(label, formatHour(preset.hour))}
              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                active ? 'bg-[#2a3036] text-[#f7f4ee]' : 'text-[#a3a7ad] hover:text-[#f0ede6]'
              }`}
            >
              <TimePresetIcon id={preset.id} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
      <span className="hidden xl:inline text-[11px] text-[#8e959c] whitespace-nowrap shrink-0">
        {msg.time.cycleHint}
      </span>
    </div>
  );
});

// ============================================================================
// DOCK LAYER 3 — Camera Presets + Essential Scene Toggles
// ============================================================================

const CameraBar = memo(function CameraBar({
  msg,
  cameraPreset,
  accentRing,
  onSelectCamera,
}: {
  msg: I18nDict;
  cameraPreset: CameraPresetId;
  accentRing: string;
  onSelectCamera: (preset: CameraPresetId) => void;
}) {
  return (
    <div
      className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 shrink-0 overflow-x-auto max-w-full"
      role="group"
      aria-label={msg.cameras.ariaLabel}
    >
      {CAMERA_PRESETS.map((preset) => {
        const active = cameraPreset === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => onSelectCamera(preset.id)}
            aria-pressed={active}
            className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
              active ? 'bg-[#2a3036] text-[#f7f4ee]' : 'text-[#a3a7ad] hover:text-[#f0ede6]'
            }`}
          >
            {msg.cameras.preset[preset.id]}
          </button>
        );
      })}
    </div>
  );
});

const QuickToggles = memo(function QuickToggles({
  msg,
  isCruising,
  campMode,
  weatherEnabled,
  lightsOn,
  audioEnabled,
  terrain,
  accentRing,
  onToggleCruise,
  onToggleCamp,
  onToggleWeather,
  onToggleLights,
  onToggleAudio,
}: {
  msg: I18nDict;
  isCruising: boolean;
  campMode: boolean;
  weatherEnabled: boolean;
  lightsOn: boolean;
  audioEnabled: boolean;
  terrain: BiomeTarget;
  accentRing: string;
  onToggleCruise: () => void;
  onToggleCamp: () => void;
  onToggleWeather: () => void;
  onToggleLights: () => void;
  onToggleAudio: () => void;
}) {
  const weatherActiveClass =
    terrain === 'snow'
      ? 'bg-[#1a2833] border-[#7ec8f2]/45 text-[#b7e0f7]'
      : terrain === 'forest'
        ? 'bg-[#1a2924] border-[#52a67c]/45 text-[#a9e4c5]'
        : 'bg-[#2c2218] border-[#df8a3c]/45 text-[#f7cca0]';

  return (
    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
      <button
        type="button"
        onClick={onToggleCruise}
        aria-pressed={isCruising}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
          isCruising
            ? 'bg-[#252b31] border-white/16 text-[#f7f4ee]'
            : 'bg-transparent border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee]'
        }`}
      >
        {isCruising ? (
          <>
            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{msg.toggles.cruise}</span>
          </>
        ) : (
          <>
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{msg.toggles.parked}</span>
          </>
        )}
      </button>

      <button
        type="button"
        onClick={onToggleCamp}
        aria-pressed={campMode}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
          campMode
            ? 'bg-[#2e2215] border-[#e89b48]/55 text-[#fad3a2]'
            : 'bg-transparent border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee]'
        }`}
      >
        <Tent className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{msg.toggles.camp}</span>
      </button>

      <button
        type="button"
        onClick={onToggleWeather}
        aria-pressed={weatherEnabled}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
          weatherEnabled
            ? weatherActiveClass
            : 'bg-transparent border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee]'
        }`}
      >
        <CloudSun className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{msg.toggles.weather}</span>
      </button>

      <button
        type="button"
        onClick={onToggleLights}
        aria-pressed={lightsOn}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
          lightsOn
            ? 'bg-[#2b261d] border-[#d99c4a]/45 text-[#f7dca8]'
            : 'bg-transparent border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee]'
        }`}
      >
        <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{msg.toggles.lights}</span>
      </button>

      <button
        type="button"
        onClick={onToggleAudio}
        aria-pressed={audioEnabled}
        aria-label={audioEnabled ? msg.toggles.muteAudioAria : msg.toggles.enableAudioAria}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
          audioEnabled
            ? 'bg-[#252b31] border-white/16 text-[#f7f4ee]'
            : 'bg-transparent border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee]'
        }`}
      >
        {audioEnabled ? (
          <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
        ) : (
          <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        <span>{msg.toggles.sound}</span>
      </button>
    </div>
  );
});

const CollapseHandle = memo(function CollapseHandle({
  msg,
  collapsed,
  compact,
  accentRing,
  onToggleCollapse,
}: {
  msg: I18nDict;
  collapsed: boolean;
  compact: boolean;
  accentRing: string;
  onToggleCollapse: () => void;
}) {
  return (
    <div className={`flex justify-center ${compact ? 'mb-1' : 'mb-1.5'}`}>
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-expanded={!collapsed}
        aria-label={collapsed ? msg.toggles.showControls : msg.toggles.hideControls}
        className={`pointer-events-auto inline-flex items-center gap-1.5 px-3.5 ${
          compact ? 'py-1' : 'py-1.5'
        } rounded-t-lg text-xs font-medium text-[#ece8df] bg-[#111418]/[0.94] border border-white/12 hover:bg-[#1e2328] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
          collapsed
            ? '-translate-y-[calc(42px+env(safe-area-inset-bottom,0px))] rounded-lg shadow-lg'
            : 'border-b-0'
        }`}
      >
        {collapsed ? (
          <>
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{msg.toggles.showControls}</span>
          </>
        ) : (
          <>
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{msg.toggles.hideControls}</span>
          </>
        )}
      </button>
    </div>
  );
});

// ============================================================================
// PHOTO MODE OVERLAY (Letterbox Guides + Minimal Floating Photo Bar)
// ============================================================================

const PhotoOverlay = memo(function PhotoOverlay({
  msg,
  photoAspect,
  justCaptured,
  photoFrozen,
  cameraFov,
  photoUiHidden,
  letterboxBarY,
  pillarboxBarX,
  accentRing,
  onSelectAspect,
  onToggleFrozen,
  onChangeFov,
  onToggleUiHidden,
  onCapture,
  onExit,
}: {
  msg: I18nDict;
  photoAspect: PhotoAspect;
  justCaptured: boolean;
  photoFrozen: boolean;
  cameraFov: number;
  photoUiHidden: boolean;
  letterboxBarY: number;
  pillarboxBarX: number;
  accentRing: string;
  onSelectAspect: (aspect: PhotoAspect) => void;
  onToggleFrozen: () => void;
  onChangeFov: (fov: number) => void;
  onToggleUiHidden: () => void;
  onCapture: () => void;
  onExit: () => void;
}) {
  return (
    <>
      {letterboxBarY > 0 && (
        <>
          <div
            className="pointer-events-none fixed top-0 left-0 right-0 z-20 bg-[#080a0c] border-b border-white/12"
            style={{ height: letterboxBarY }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none fixed bottom-0 left-0 right-0 z-20 bg-[#080a0c] border-t border-white/12"
            style={{ height: letterboxBarY }}
            aria-hidden="true"
          />
        </>
      )}
      {pillarboxBarX > 0 && (
        <>
          <div
            className="pointer-events-none fixed top-0 bottom-0 left-0 z-20 bg-[#080a0c] border-r border-white/12"
            style={{ width: pillarboxBarX }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none fixed top-0 bottom-0 right-0 z-20 bg-[#080a0c] border-l border-white/12"
            style={{ width: pillarboxBarX }}
            aria-hidden="true"
          />
        </>
      )}

      {photoUiHidden ? (
        <div className="pointer-events-none fixed bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] right-[calc(1rem+env(safe-area-inset-right,0px))] z-30">
          <button
            type="button"
            onClick={onToggleUiHidden}
            className={`pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#ece8df] bg-[#111418]/[0.94] border border-white/14 hover:bg-[#1f242a] shadow-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{msg.photo.showBar}</span>
          </button>
        </div>
      ) : (
        <div className="pointer-events-none fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] left-1/2 z-30 -translate-x-1/2 w-[min(780px,calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))]">
          <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-[#111418]/[0.94] border border-white/14 px-3.5 py-2.5 shadow-[0_14px_38px_rgba(0,0,0,0.62)]">
            <button
              type="button"
              onClick={onToggleFrozen}
              aria-pressed={photoFrozen}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                photoFrozen
                  ? 'bg-[#2a2319] border-[#e88a3a]/60 text-[#ffd8a8]'
                  : 'bg-[#1d2227] border-white/12 text-[#f0ede6] hover:bg-[#272d34]'
              }`}
            >
              {photoFrozen ? (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{msg.photo.resume}</span>
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{msg.photo.freeze}</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-2 flex-1 min-w-[140px]">
              <span className="text-[11px] font-medium text-[#a5a8ad] uppercase tracking-wider shrink-0">
                {msg.photo.fovLabel}
              </span>
              <input
                type="range"
                min={24}
                max={72}
                step={1}
                value={cameraFov}
                onChange={(e) => onChangeFov(Number(e.target.value))}
                aria-label={msg.photo.fovAria}
                className={`fov-slider flex-1 min-w-[72px] h-5 focus-visible:outline-none focus-visible:ring-2 ${accentRing} rounded`}
              />
              <span className="font-mono-nums text-xs text-[#e8e3d9] w-8 text-right shrink-0">
                {Math.round(cameraFov)}°
              </span>
            </div>

            <div
              className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/10 shrink-0"
              role="group"
              aria-label={msg.photo.aspectAria}
            >
              {PHOTO_ASPECT_IDS.map((aspectId) => {
                const active = photoAspect === aspectId;
                return (
                  <button
                    key={aspectId}
                    type="button"
                    onClick={() => onSelectAspect(aspectId)}
                    aria-pressed={active}
                    className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                      active ? 'bg-[#2a3036] text-[#f7f4ee]' : 'text-[#a3a7ad] hover:text-[#f0ede6]'
                    }`}
                  >
                    {msg.photo.aspect[aspectId]}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onToggleUiHidden}
                title={msg.photo.hideUiTitle}
                aria-label={msg.photo.hideUiAria}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee] hover:bg-[#22272d] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
              >
                <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{msg.photo.hideUi}</span>
              </button>

              <button
                type="button"
                onClick={onCapture}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-[#faf7f2] bg-[#d94e28] hover:bg-[#e85a32] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a]"
              >
                {justCaptured ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{msg.photo.savedPng}</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{msg.photo.capturePng}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onExit}
                title={msg.photo.exitTitle}
                aria-label={msg.photo.exitAria}
                className={`inline-flex items-center justify-center p-1.5 rounded-lg text-[#b0b4ba] hover:text-[#f7f4ee] hover:bg-[#252b31] border border-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
});

// ============================================================================
// CONTROL DOCK
// ============================================================================

export const ControlDock = memo(function ControlDock({
  locale,
  onToggleLocale,
  snapshot,
  collapsed,
  photoUiHidden,
  inputControlMode,
  onToggleCollapse,
  onTogglePhotoUiHidden,
  onSelectBiome,
  onSelectVehicle,
  onSelectPaint,
  onSelectCamera,
  onSelectDriveMode,
  onSelectInputControlMode,
  onSelectGoatMode,
  onSelectDadaoMode,
  onToggleCrawlControl,
  onToggleTankTurn,
  onSelectDadaoPowertrain,
  onSelectDadaoDamper,
  onToggleDadaoMobox,
  onToggleDadaoTailgate,
  onToggleDadaoSnorkel,
  onToggleCruise,
  onToggleCamp,
  onTriggerHorn,
  onToggleLights,
  onToggleWeather,
  onToggleAudio,
  onSetTimeOfDay,
  onToggleRoof,
  onToggleDoors,
  onChangeLicensePlate,
  onSetPhotoMode,
  onTogglePhotoFrozen,
  onChangeCameraFov,
  onCaptureScreenshot,
  onOpenGuide,
  shareState,
  shareFallbackUrl,
  cardState,
  onPatchConfig,
  onResetConfig,
  onShareConfig,
  onExportConfigCard,
  onStartTestDrive,
  onCancelTestDrive,
  onActiveTabChange,
}: ControlDockProps) {
  const [activeTab, setActiveTab] = useState<DockTabId>('drive');
  const handleSelectTab = useCallback(
    (tab: DockTabId) => {
      setActiveTab(tab);
      onActiveTabChange?.(tab);
    },
    [onActiveTabChange],
  );
  const [photoAspect, setPhotoAspect] = useState<PhotoAspect>('full');
  const [justCaptured, setJustCaptured] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const captureTimerRef = useRef<number | null>(null);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  const msg = getMessages(locale);

  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    return () => {
      if (captureTimerRef.current !== null) {
        window.clearTimeout(captureTimerRef.current);
      }
    };
  }, []);

  const impact = snapshot.lastImpact ?? null;
  const impactAge = impact ? nowMs - impact.timestamp : Number.POSITIVE_INFINITY;
  const impactVisible = Boolean(impact && impactAge >= 0 && impactAge < IMPACT_WINDOW_MS);

  useEffect(() => {
    if (!impact) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 100);
    const stop = window.setTimeout(() => {
      window.clearInterval(id);
      setNowMs(Date.now());
    }, IMPACT_WINDOW_MS + 50);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(stop);
    };
  }, [impact?.timestamp, impact?.kind, impact?.intensity]);

  const weights = resolveBiomeWeights(snapshot);
  const desertPct = Math.round(weights.desert * 100);
  const forestPct = Math.round(weights.forest * 100);
  const snowPct = Math.round(weights.snow * 100);
  const activeBiome = dominantBiome(weights);
  const isSnowDominant = activeBiome === 'snow' || snowPct >= 40;
  const accentRing = isSnowDominant
    ? 'focus-visible:ring-[#7ec8f2]'
    : 'focus-visible:ring-[#e88a3a]';
  const accentHex = isSnowDominant ? '#7ec8f2' : '#e88a3a';
  const formattedTime = formatHour(snapshot.timeOfDay);
  const timePhaseLabel = msg.time.preset[getTimePhaseId(snapshot.timeOfDay)];
  const activeVehicle: VehicleId = snapshot.activeVehicle ?? 'bronco';
  const isDadao = activeVehicle === 'dadao';
  const activeDadaoMode: DadaoModeId = snapshot.dadaoMode ?? 'eco';
  const crawlControl = Boolean(snapshot.crawlControl);
  const tankTurn = Boolean(snapshot.tankTurn);
  const activePaintId = isDadao
    ? (snapshot.dadaoPaintId ?? snapshot.paintId)
    : (snapshot.broncoPaintId ?? snapshot.paintId);
  const activePowertrain: DadaoPowertrainId = snapshot.dadaoPowertrain ?? 'diesel-25t';
  const activeDamper: DadaoDamperModeId = snapshot.dadaoDamper ?? 'overland';
  const compact = viewport.w < 460;
  // Layout is driven by the tracked viewport instead of CSS breakpoints so the dock can
  // collapse to a single row on short phone-landscape screens without overlapping the HUD
  const wide = viewport.w >= 720;
  const short = viewport.h < 480;
  const roomy = viewport.w >= 1024;

  const activeBiomeLabel = useMemo(() => {
    const calm = snapshot.weatherEnabled ? timePhaseLabel : msg.biomes.calmWeather;
    if (snowPct >= 96) return `${msg.biomes.ambientName.snow} · ${calm}`;
    if (forestPct >= 96) return `${msg.biomes.ambientName.forest} · ${calm}`;
    if (desertPct >= 96) return `${msg.biomes.ambientName.desert} · ${calm}`;
    return `${msg.biomes.weightPrefix.desert} ${desertPct}% · ${msg.biomes.weightPrefix.forest} ${forestPct}% · ${msg.biomes.weightPrefix.snow} ${snowPct}%`;
  }, [desertPct, forestPct, snowPct, snapshot.weatherEnabled, timePhaseLabel, msg]);

  const interactionHint =
    snapshot.driveMode === 'manual'
      ? inputControlMode === 'virtual'
        ? msg.hints.manualVirtual
        : msg.hints.manualKeyboard
      : snapshot.cameraPreset === 'cockpit'
        ? msg.hints.cockpit
        : msg.hints.orbit;

  const contextLine = `${activeBiomeLabel} · ${formattedTime} · ${interactionHint}`;

  const impactFade = impactVisible ? Math.max(0, 1 - impactAge / IMPACT_WINDOW_MS) : 0;
  const impactLabel = impact
    ? (msg.telemetry.impacts[impact.kind] ?? msg.telemetry.impactFallback)
    : '';
  const impactIntensity = Math.round(Math.min(1, Math.max(0, impact?.intensity ?? 0)) * 100);

  const handleCapture = useCallback(() => {
    onCaptureScreenshot(photoAspect);
    setJustCaptured(true);
    if (captureTimerRef.current !== null) {
      window.clearTimeout(captureTimerRef.current);
    }
    captureTimerRef.current = window.setTimeout(() => {
      captureTimerRef.current = null;
      setJustCaptured(false);
    }, 1200);
  }, [onCaptureScreenshot, photoAspect]);

  const handleEnterPhotoMode = useCallback(() => {
    onSetPhotoMode(true);
  }, [onSetPhotoMode]);

  const handleExitPhotoMode = useCallback(() => {
    onSetPhotoMode(false);
  }, [onSetPhotoMode]);

  const handleOpenConfigurator = useCallback(() => {
    handleSelectTab('configurator');
  }, [handleSelectTab]);

  const handleStartTestDrive = useCallback(() => {
    onStartTestDrive();
    handleSelectTab('drive');
  }, [onStartTestDrive, handleSelectTab]);

  // Compute exact letterbox / pillarbox pixel dimensions for Photo Mode composition guides
  let letterboxBarY = 0;
  let pillarboxBarX = 0;
  if (snapshot.photoMode && photoAspect !== 'full' && viewport.w > 0 && viewport.h > 0) {
    const targetRatio = photoAspect === '21:9' ? 21 / 9 : 16 / 9;
    const currentRatio = viewport.w / viewport.h;
    if (currentRatio > targetRatio) {
      pillarboxBarX = Math.max(0, Math.round((viewport.w - viewport.h * targetRatio) / 2));
    } else {
      letterboxBarY = Math.max(0, Math.round((viewport.h - viewport.w / targetRatio) / 2));
    }
  }

  if (snapshot.photoMode) {
    return (
      <PhotoOverlay
        msg={msg}
        photoAspect={photoAspect}
        justCaptured={justCaptured}
        photoFrozen={snapshot.photoFrozen}
        cameraFov={snapshot.cameraFov}
        photoUiHidden={photoUiHidden}
        letterboxBarY={letterboxBarY}
        pillarboxBarX={pillarboxBarX}
        accentRing={accentRing}
        onSelectAspect={setPhotoAspect}
        onToggleFrozen={onTogglePhotoFrozen}
        onChangeFov={onChangeCameraFov}
        onToggleUiHidden={onTogglePhotoUiHidden}
        onCapture={handleCapture}
        onExit={handleExitPhotoMode}
      />
    );
  }

  return (
    <>
      {/* Top HUD: status (left) vs telemetry + utility strip (right) */}
      <div
        className={`pointer-events-none fixed top-0 inset-x-0 z-20 flex flex-col gap-1.5 pl-[calc(1rem+env(safe-area-inset-left,0px))] pr-[calc(1rem+env(safe-area-inset-right,0px))] sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:pl-[calc(1.5rem+env(safe-area-inset-left,0px))] sm:pr-[calc(1.5rem+env(safe-area-inset-right,0px))] ${
          short
            ? 'pt-[calc(0.5rem+env(safe-area-inset-top,0px))] [&_h1]:text-[15px]'
            : 'pt-[calc(0.75rem+env(safe-area-inset-top,0px))] sm:pt-[calc(1.25rem+env(safe-area-inset-top,0px))]'
        }`}
      >
        <BrandLockup
          title={msg.brand.title}
          vehicleName={msg.brand.vehicleSubtitle[activeVehicle]}
          accentHex={accentHex}
          contextLine={contextLine}
        />

        <aside
          aria-label={msg.telemetry.ariaLabel}
          className="flex flex-col items-start sm:items-end gap-1.5 shrink-0 max-w-full"
        >
          {/* Row A — Telemetry pill + utility strip */}
          <div className="flex flex-wrap items-center gap-1.5 max-w-full">
            <TelemetryPill
              msg={msg}
              speedKmh={snapshot.speedKmh}
              pitchDeg={snapshot.pitchDeg}
              rollDeg={snapshot.rollDeg}
              vehicle={activeVehicle}
              goatMode={snapshot.goatMode}
              dadaoMode={activeDadaoMode}
              crawlControl={crawlControl}
              tankTurn={tankTurn}
              powertrainLabel={
                isDadao ? msg.garage.dadaoPowertrain.options[activePowertrain].compact : null
              }
            />
            <UtilityStrip
              msg={msg}
              locale={locale}
              accentRing={accentRing}
              onToggleLocale={onToggleLocale}
              onEnterPhotoMode={handleEnterPhotoMode}
              onOpenGuide={onOpenGuide}
            />
          </div>

          {/* Row B — Conditional alerts underneath telemetry */}
          <HudAlerts
            msg={msg}
            impactVisible={impactVisible}
            impactLabel={impactLabel}
            impactIntensity={impactIntensity}
            impactOpacity={0.35 + impactFade * 0.65}
            showKeyHints={snapshot.driveMode === 'manual' && inputControlMode === 'keyboard'}
            campLabel={snapshot.campMode ? msg.telemetry.campDeployed[activeVehicle] : null}
          />
        </aside>
      </div>

      {/* Unified Collapsible Bottom Control Dock (solid RGBA — zero backdrop-filter over WebGL) */}
      <div
        data-bronco-control-dock
        className={`pointer-events-none fixed bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] left-1/2 z-20 w-[min(980px,calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] -translate-x-1/2 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          collapsed
            ? 'translate-y-[calc(100%+18px+env(safe-area-inset-bottom,0px))]'
            : 'translate-y-0'
        }`}
      >
        <CollapseHandle
          msg={msg}
          collapsed={collapsed}
          compact={short}
          accentRing={accentRing}
          onToggleCollapse={onToggleCollapse}
        />

        <div
          className={`pointer-events-auto rounded-xl bg-[#111418]/[0.94] border border-white/12 px-3 sm:px-4 shadow-[0_14px_38px_rgba(0,0,0,0.52)] ${
            short
              ? 'py-1 [&_button]:py-0.5 [&_button]:text-[11px]'
              : 'py-2.5'
          }`}
        >
          {/* Layer 1 — Vehicle selector | Terrain selector | Function tabs */}
          <div
            className={`flex flex-wrap items-center gap-2 border-b border-white/10 ${
              short ? 'pb-1' : 'pb-2'
            }`}
          >
            <VehicleSelector
              msg={msg}
              activeVehicle={activeVehicle}
              compact={compact}
              accentRing={accentRing}
              onSelectVehicle={onSelectVehicle}
            />

            <div className={wide ? 'order-3' : 'order-2 ml-auto'}>
              <DockTabs
                msg={msg}
                activeTab={activeTab}
                compact={compact}
                accentRing={accentRing}
                onSelectTab={handleSelectTab}
              />
            </div>

            <div
              className={
                wide ? 'order-2 flex-1 flex justify-center min-w-0' : 'order-3 w-full'
              }
            >
              <TerrainSelector
                msg={msg}
                targetBiome={snapshot.targetBiome}
                isTransferring={snapshot.isTransferring}
                progress={weights[snapshot.targetBiome]}
                compact={compact}
                fullWidth={!wide}
                accentRing={accentRing}
                onSelectBiome={onSelectBiome}
              />
            </div>
          </div>

          {/* Layer 2 — Contextual panel */}
          <div className={`border-b border-white/8 ${short ? 'py-1' : 'py-2'}`}>
            {activeTab === 'drive' && (
              <DrivePanel
                msg={msg}
                vehicle={activeVehicle}
                driveMode={snapshot.driveMode}
                inputControlMode={inputControlMode}
                goatMode={snapshot.goatMode}
                dadaoMode={activeDadaoMode}
                crawlControl={crawlControl}
                tankTurn={tankTurn}
                inline={wide}
                showGroupLabels={roomy}
                accentRing={accentRing}
                onSelectDriveMode={onSelectDriveMode}
                onSelectInputControlMode={onSelectInputControlMode}
                onSelectGoatMode={onSelectGoatMode}
                onSelectDadaoMode={onSelectDadaoMode}
                onToggleCrawlControl={onToggleCrawlControl}
                onToggleTankTurn={onToggleTankTurn}
                onTriggerHorn={onTriggerHorn}
              />
            )}

            {activeTab === 'configurator' && (
              <ConfiguratorPanel
                config={snapshot.config}
                campMode={snapshot.campMode}
                msg={msg}
                accentColor={accentHex}
                compact={compact}
                dense={short}
                viewMode={snapshot.viewMode}
                testDrivePhase={snapshot.testDrivePhase}
                shareState={shareState}
                shareFallbackUrl={shareFallbackUrl}
                cardState={cardState}
                onPatchConfig={onPatchConfig}
                onResetConfig={onResetConfig}
                onShareConfig={onShareConfig}
                onExportConfigCard={onExportConfigCard}
                onStartTestDrive={handleStartTestDrive}
                onCancelTestDrive={onCancelTestDrive}
              />
            )}

            {activeTab === 'vehicle' && (
              <VehiclePanel
                msg={msg}
                vehicle={activeVehicle}
                paintId={activePaintId}
                roofOff={snapshot.roofOff}
                doorsOff={snapshot.doorsOff}
                dadaoPowertrain={activePowertrain}
                dadaoDamper={activeDamper}
                dadaoMobox={Boolean(snapshot.dadaoMobox)}
                dadaoTailgateOpen={Boolean(snapshot.dadaoTailgateOpen)}
                dadaoSnorkel={snapshot.dadaoSnorkel ?? true}
                licensePlate={snapshot.licensePlate}
                compact={viewport.w < 520}
                dense={short}
                accentRing={accentRing}
                onSelectPaint={onSelectPaint}
                onToggleRoof={onToggleRoof}
                onToggleDoors={onToggleDoors}
                onSelectDadaoPowertrain={onSelectDadaoPowertrain}
                onSelectDadaoDamper={onSelectDadaoDamper}
                onToggleDadaoMobox={onToggleDadaoMobox}
                onToggleDadaoTailgate={onToggleDadaoTailgate}
                onToggleDadaoSnorkel={onToggleDadaoSnorkel}
                onChangeLicensePlate={onChangeLicensePlate}
                onOpenConfigurator={handleOpenConfigurator}
              />
            )}

            {activeTab === 'time' && (
              <TimePanel
                msg={msg}
                timeOfDay={snapshot.timeOfDay}
                accentRing={accentRing}
                onSetTimeOfDay={onSetTimeOfDay}
              />
            )}
          </div>

          {/* Layer 3 — Camera presets | Essential quick toggles */}
          <div
            className={`flex flex-wrap items-center justify-between gap-x-3 ${
              short ? 'gap-y-1 pt-1' : 'gap-y-2 pt-2'
            }`}
          >
            <CameraBar
              msg={msg}
              cameraPreset={snapshot.cameraPreset}
              accentRing={accentRing}
              onSelectCamera={onSelectCamera}
            />
            <QuickToggles
              msg={msg}
              isCruising={snapshot.isCruising}
              campMode={snapshot.campMode}
              weatherEnabled={snapshot.weatherEnabled}
              lightsOn={snapshot.lightsOn}
              audioEnabled={snapshot.audioEnabled}
              terrain={activeBiome}
              accentRing={accentRing}
              onToggleCruise={onToggleCruise}
              onToggleCamp={onToggleCamp}
              onToggleWeather={onToggleWeather}
              onToggleLights={onToggleLights}
              onToggleAudio={onToggleAudio}
            />
          </div>
        </div>
      </div>
    </>
  );
});
