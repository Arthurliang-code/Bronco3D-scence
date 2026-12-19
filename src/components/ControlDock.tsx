import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CircleHelp,
  CloudSun,
  Disc3,
  Eye,
  EyeOff,
  Gamepad2,
  Gauge,
  Keyboard,
  Lightbulb,
  Megaphone,
  Moon,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  Scan,
  SlidersHorizontal,
  Snowflake,
  Sun,
  Sunrise,
  Sunset,
  Tent,
  Trees,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  CAMERA_PRESETS,
  DADAO_MODES,
  DADAO_MODE_MAP,
  GOAT_MODES,
  GOAT_MODE_MAP,
  TIME_PRESETS,
  type BiomeTarget,
  type CameraPresetId,
  type DadaoModeId,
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

export type DockTabId = 'configurator' | 'drive' | 'environment';

export interface ControlDockProps {
  locale: Locale;
  onToggleLocale: () => void;
  snapshot: SceneSnapshot;
  activeTab: DockTabId;
  onSelectTab: (tab: DockTabId) => void;
  panelOpen: boolean;
  onPanelOpenChange: (open: boolean) => void;
  viewport: { w: number; h: number };
  touchDriveVisible: boolean;
  onSheetHeightChange: (height: number) => void;
  photoUiHidden: boolean;
  inputControlMode: InputControlMode;
  onTogglePhotoUiHidden: () => void;
  onSelectBiome: (target: BiomeTarget) => void;
  onSelectVehicle: (id: VehicleId) => void;
  onSelectCamera: (preset: CameraPresetId) => void;
  onSelectDriveMode: (mode: DriveMode) => void;
  onSelectInputControlMode: (mode: InputControlMode) => void;
  onSelectGoatMode: (mode: GoatModeId) => void;
  onSelectDadaoMode: (mode: DadaoModeId) => void;
  onToggleCrawlControl: () => void;
  onToggleTankTurn: () => void;
  onToggleCruise: () => void;
  onToggleCamp: () => void;
  onTriggerHorn: () => void;
  onToggleLights: () => void;
  onToggleWeather: () => void;
  onToggleAudio: () => void;
  onSetTimeOfDay: (hour: number) => void;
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
}

export function isPortraitMobileViewport(viewport: { w: number; h: number }): boolean {
  return viewport.w < 640 && viewport.h >= 480;
}

export function getDrawerWidth(viewport: { w: number; h: number }): number {
  if (viewport.h < 480) return 276;
  if (viewport.w >= 1200) return 356;
  if (viewport.w >= 900) return 312;
  return 276;
}

const DOCK_TAB_IDS: DockTabId[] = ['configurator', 'drive', 'environment'];

const PHOTO_ASPECT_IDS: PhotoAspect[] = ['full', '16:9', '21:9'];

const BIOME_IDS: BiomeTarget[] = ['desert', 'forest', 'snow'];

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

type QuickDensity = 'mini' | 'compact' | 'medium' | 'full';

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
      return <Sunrise className="h-3 w-3" aria-hidden="true" />;
    case 'day':
      return <Sun className="h-3 w-3" aria-hidden="true" />;
    case 'sunset':
      return <Sunset className="h-3 w-3" aria-hidden="true" />;
    case 'night':
      return <Moon className="h-3 w-3" aria-hidden="true" />;
  }
}

function BiomeIcon({ id, className }: { id: BiomeTarget; className?: string }) {
  if (id === 'forest') return <Trees className={className ?? 'h-4 w-4'} aria-hidden="true" />;
  if (id === 'snow') return <Snowflake className={className ?? 'h-4 w-4'} aria-hidden="true" />;
  return <Sun className={className ?? 'h-4 w-4'} aria-hidden="true" />;
}

function CameraPresetIcon({ id, className }: { id: CameraPresetId; className?: string }) {
  const cls = className ?? 'h-3.5 w-3.5';
  switch (id) {
    case 'hero':
      return <Camera className={cls} aria-hidden="true" />;
    case 'chase':
      return <Navigation className={cls} aria-hidden="true" />;
    case 'profile':
      return <Scan className={cls} aria-hidden="true" />;
    case 'aerial':
      return <Eye className={cls} aria-hidden="true" />;
    case 'cockpit':
      return <Gauge className={cls} aria-hidden="true" />;
    case 'wheel':
      return <Disc3 className={cls} aria-hidden="true" />;
  }
}

// ============================================================================
// TOP HUD — Status (left) vs Telemetry + Utility (right)
// ============================================================================

const BrandLockup = memo(function BrandLockup({
  title,
  vehicleName,
  accentHex,
  contextLine,
  compact,
}: {
  title: string;
  vehicleName: string;
  accentHex: string;
  contextLine: string;
  compact: boolean;
}) {
  return (
    <header
      data-brand-lockup
      className="min-w-0 max-w-full flex-1 rounded-2xl py-1.5 pl-3 pr-6 -ml-2"
      style={{
        background:
          'linear-gradient(90deg, rgba(14,17,22,0.78) 0%, rgba(14,17,22,0.52) 58%, rgba(14,17,22,0) 100%)',
      }}
    >
      <h1
        className={`font-display font-bold tracking-[0.03em] text-[#f7f4ee] leading-tight truncate ${
          compact ? 'text-[15px]' : 'text-[22px]'
        }`}
        style={{ textShadow: '0 1px 2px rgba(0,0,0,0.9), 0 2px 10px rgba(0,0,0,0.7)' }}
      >
        {title}
      </h1>
      <p
        className={`font-medium text-[#e8e3d9]/90 tracking-[0.02em] truncate ${
          compact ? 'text-[11px]' : 'text-xs'
        }`}
        style={{ textShadow: '0 1px 2px rgba(0,0,0,0.95), 0 2px 8px rgba(0,0,0,0.75)' }}
      >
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
  compact,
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
  compact: boolean;
}) {
  const isDadao = vehicle === 'dadao';
  const pitchSign = pitchDeg > 0 ? '+' : '';
  const rollSign = rollDeg > 0 ? '+' : '';
  return (
    <div
      className={`flex max-w-full flex-nowrap items-center whitespace-nowrap rounded-xl border border-white/12 bg-[#111418]/[0.94] shadow-[0_10px_28px_rgba(0,0,0,0.45)] ${
        compact ? 'gap-x-2 px-2.5 py-1.5' : 'gap-x-3 px-3.5 py-2'
      }`}
    >
      <div className="flex shrink-0 items-baseline gap-1">
        <span
          className={`font-mono-nums font-bold leading-none text-[#f7f4ee] ${
            compact ? 'text-base' : 'text-lg'
          }`}
        >
          {speedKmh}
        </span>
        <span className="text-[10px] font-medium uppercase tracking-wider text-[#9ea4ab]">
          {msg.telemetry.speedUnit}
        </span>
      </div>

      {!compact && (
        <>
          <span className="h-4 w-px shrink-0 bg-white/12" aria-hidden="true" />
          <div className="flex shrink-0 items-center gap-2.5 text-[11px] font-mono-nums text-[#d6d2c8]">
            <span title={msg.telemetry.pitchTitle}>
              <span className="mr-1 text-[#8e959c]">{msg.telemetry.pitchLabel}</span>
              {pitchSign}
              {pitchDeg}°
            </span>
            <span title={msg.telemetry.rollTitle}>
              <span className="mr-1 text-[#8e959c]">{msg.telemetry.rollLabel}</span>
              {rollSign}
              {rollDeg}°
            </span>
          </div>
        </>
      )}

      <span className="h-4 w-px shrink-0 bg-white/12" aria-hidden="true" />

      <div className="flex shrink-0 items-center gap-1" data-telemetry-mode-badges>
        {isDadao ? (
          <>
            <span
              className="whitespace-nowrap rounded bg-white/6 px-1.5 py-0.5 font-mono-nums text-[10px] font-bold tracking-[0.04em]"
              style={{ color: DADAO_MODE_MAP[dadaoMode].accentHex }}
            >
              ATS · {msg.drive.dadaoModes[dadaoMode].badge}
            </span>
            {crawlControl && (
              <span className="whitespace-nowrap rounded border border-[#34d399]/40 bg-[#163129] px-1.5 py-0.5 text-[10px] font-bold tracking-[0.04em] text-[#6ee7b7]">
                {msg.telemetry.crawlBadge}
              </span>
            )}
            {tankTurn && (
              <span className="whitespace-nowrap rounded border border-[#f59e0b]/45 bg-[#312212] px-1.5 py-0.5 text-[10px] font-bold tracking-[0.04em] text-[#fcd34d]">
                {msg.telemetry.tankTurnBadge}
              </span>
            )}
          </>
        ) : (
          <span
            className="whitespace-nowrap rounded bg-white/6 px-1.5 py-0.5 font-mono-nums text-[10px] font-bold tracking-[0.04em]"
            style={{ color: GOAT_MODE_MAP[goatMode].accentHex }}
          >
            G.O.A.T. · {msg.drive.goatModes[goatMode].badge}
          </span>
        )}
        {powertrainLabel && (
          <span className="whitespace-nowrap rounded bg-white/6 px-1.5 py-0.5 text-[10px] font-semibold tracking-[0.02em] text-[#c9ced4]">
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
  compact,
  panelOpen,
  onToggleLocale,
  onEnterPhotoMode,
  onOpenGuide,
  onToggleWorkbench,
}: {
  msg: I18nDict;
  locale: Locale;
  accentRing: string;
  compact: boolean;
  panelOpen: boolean;
  onToggleLocale: () => void;
  onEnterPhotoMode: () => void;
  onOpenGuide: () => void;
  onToggleWorkbench: () => void;
}) {
  const workbenchLabel = panelOpen
    ? msg.dock.collapseWorkbench
    : compact
      ? msg.dock.openWorkbenchCompact
      : msg.dock.openWorkbench;

  return (
    <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap">
      <button
        type="button"
        data-locale-toggle
        onClick={onToggleLocale}
        title={msg.localeToggle.switchToTitle}
        aria-label={msg.localeToggle.ariaLabel}
        className={`inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-white/12 bg-[#111418]/[0.94] px-2 py-1.5 text-xs font-semibold transition-colors hover:bg-[#1f242a] focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
      >
        <span className={locale === 'zh' ? 'text-[#f7f4ee]' : 'text-[#848a91]'}>中</span>
        <span className="text-white/25">/</span>
        <span className={locale === 'en' ? 'text-[#f7f4ee]' : 'text-[#848a91]'}>EN</span>
      </button>

      <button
        type="button"
        onClick={onEnterPhotoMode}
        title={msg.toggles.photoTitle}
        aria-label={msg.toggles.photo}
        className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/14 bg-[#111418]/[0.94] px-2.5 py-1.5 text-xs font-semibold text-[#f7f4ee] transition-colors hover:bg-[#1f242a] focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
      >
        <Camera className="h-3.5 w-3.5" aria-hidden="true" />
        {!compact && <span>{msg.toggles.photo}</span>}
      </button>

      <button
        type="button"
        onClick={onOpenGuide}
        title={msg.toggles.guideTitle}
        aria-label={msg.toggles.guideAria}
        className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/12 bg-[#111418]/[0.94] px-2.5 py-1.5 text-xs font-semibold text-[#d6d2c8] transition-colors hover:bg-[#1f242a] hover:text-[#f7f4ee] focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
      >
        <CircleHelp className="h-3.5 w-3.5 text-[#e88a3a]" aria-hidden="true" />
        {!compact && <span>{msg.toggles.guide}</span>}
      </button>

      <button
        type="button"
        data-open-configurator={panelOpen ? undefined : 'true'}
        aria-expanded={panelOpen}
        onClick={onToggleWorkbench}
        title={panelOpen ? msg.dock.collapseWorkbench : msg.dock.openWorkbench}
        className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
          panelOpen
            ? 'border-white/14 bg-[#111418]/[0.94] text-[#f7f4ee] hover:bg-[#1f242a]'
            : 'border-[#f08a58]/70 bg-[#d94e28] text-[#faf7f2] shadow-[0_4px_14px_rgba(217,78,40,0.35)] hover:bg-[#e85a32]'
        }`}
      >
        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{workbenchLabel}</span>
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
          className="min-w-[148px] max-w-[220px] rounded-lg border border-[#d94e28]/45 bg-[#1a1210]/[0.94] px-2.5 py-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.4)]"
          style={{ opacity: impactOpacity }}
          aria-live="polite"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold tracking-[0.08em] text-[#f5c792]">
              {impactLabel}
            </span>
            <span className="font-mono-nums text-[10px] text-[#e88a3a]">{impactIntensity}%</span>
          </div>
          <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-[#d94e28] transition-[width] duration-100"
              style={{ width: `${impactIntensity}%` }}
            />
          </div>
        </div>
      )}

      {showKeyHints && (
        <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#111418]/[0.94] px-2.5 py-1 text-[11px] text-[#c8ccd1] shadow-[0_6px_18px_rgba(0,0,0,0.38)]">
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
        <div className="rounded-lg border border-[#d99c4a]/35 bg-[#1c1813]/[0.94] px-2.5 py-1 text-[11px] font-medium text-[#f5cca0] shadow-[0_6px_18px_rgba(0,0,0,0.38)]">
          {campLabel}
        </div>
      )}
    </>
  );
});

// ============================================================================
// SHARED CONTROLS — Vehicle switcher, 3-tab bar, workbench header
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
      className="flex min-w-0 items-center gap-0.5 rounded-lg border border-white/10 bg-[#0d0f12] p-0.5"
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
            className={`shrink-0 cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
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

const DockTabs = memo(function DockTabs({
  msg,
  activeTab,
  fullWidth,
  accentRing,
  onSelectTab,
}: {
  msg: I18nDict;
  activeTab: DockTabId;
  fullWidth: boolean;
  accentRing: string;
  onSelectTab: (tab: DockTabId) => void;
}) {
  return (
    <div
      className={`flex shrink-0 items-center gap-0.5 rounded-lg border border-white/10 bg-[#0d0f12] p-0.5 ${
        fullWidth ? 'w-full' : ''
      }`}
      role="tablist"
      aria-label={msg.tabs.ariaLabel}
    >
      {DOCK_TAB_IDS.map((tabId) => {
        const active = activeTab === tabId;
        return (
          <button
            key={tabId}
            type="button"
            role="tab"
            aria-selected={active}
            {...(tabId === 'configurator' ? { 'data-open-configurator': 'true' } : {})}
            onClick={() => onSelectTab(tabId)}
            className={`${
              fullWidth ? 'flex-1' : ''
            } shrink-0 cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
              active ? 'bg-[#2a3036] text-[#f7f4ee]' : 'text-[#8f959d] hover:text-[#e6e2d8]'
            }`}
          >
            {msg.tabs[tabId]}
          </button>
        );
      })}
    </div>
  );
});

const WorkbenchHeader = memo(function WorkbenchHeader({
  msg,
  activeVehicle,
  activeTab,
  compact,
  showHandle,
  accentRing,
  onSelectVehicle,
  onSelectTab,
  onCollapse,
}: {
  msg: I18nDict;
  activeVehicle: VehicleId;
  activeTab: DockTabId;
  compact: boolean;
  showHandle: boolean;
  accentRing: string;
  onSelectVehicle: (id: VehicleId) => void;
  onSelectTab: (tab: DockTabId) => void;
  onCollapse: () => void;
}) {
  return (
    <>
      {showHandle ? (
        <div className="flex shrink-0 justify-center pb-1 pt-2">
          <span className="h-1 w-9 rounded-full bg-white/20" aria-hidden="true" />
        </div>
      ) : null}
      <div
        className={`flex shrink-0 flex-col gap-2 border-b border-white/8 px-3 pb-2.5 ${
          showHandle ? '' : 'pt-3'
        }`}
      >
        <div className="flex min-w-0 items-center justify-between gap-2">
          <VehicleSelector
            msg={msg}
            activeVehicle={activeVehicle}
            compact={compact}
            accentRing={accentRing}
            onSelectVehicle={onSelectVehicle}
          />
          <button
            type="button"
            onClick={onCollapse}
            title={msg.dock.collapseWorkbench}
            aria-label={msg.dock.collapseWorkbench}
            className={`inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#0d0f12] text-[#b0b4ba] transition-colors hover:bg-[#22272d] hover:text-[#f7f4ee] focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <DockTabs
          msg={msg}
          activeTab={activeTab}
          fullWidth
          accentRing={accentRing}
          onSelectTab={onSelectTab}
        />
      </div>
    </>
  );
});

// ============================================================================
// CONTEXTUAL PANELS — Drive & Environment (Configurator lives in its own file)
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
    <div className="flex min-w-0 flex-col gap-2.5">
      <section className="flex min-w-0 flex-col gap-2 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2.5">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#8e959c]">
          {msg.drive.coreGroupLabel}
        </h3>

        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="whitespace-nowrap text-[11px] text-[#a5a8ad]">
            {msg.drive.modeAria}
          </span>
          <div
            className="flex shrink-0 items-center gap-0.5 rounded-lg border border-white/8 bg-[#0d0f12] p-0.5"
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
                  className={`shrink-0 cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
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
        </div>

        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="whitespace-nowrap text-[11px] text-[#a5a8ad]">
            {msg.drive.inputLabel}
          </span>
          <div
            className="flex shrink-0 items-center gap-0.5 rounded-lg border border-white/8 bg-[#0d0f12] p-0.5"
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
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                    active
                      ? 'bg-[#2a3036] text-[#f7f4ee]'
                      : 'text-[#a3a7ad] hover:text-[#f0ede6]'
                  }`}
                >
                  <mode.Icon className="h-3 w-3" aria-hidden="true" />
                  {mode.label}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={onTriggerHorn}
          title={msg.drive.hornTitle}
          aria-label={msg.drive.hornAria}
          className={`inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#0d0f12] text-xs font-medium text-[#b0b4ba] transition-colors hover:bg-[#1e2329] hover:text-[#f7f4ee] active:bg-[#2d3339] focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
        >
          <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{msg.drive.hornLabel}</span>
        </button>
      </section>

      <section
        data-drive-system={isDadao ? 'ats' : 'goat'}
        role="group"
        aria-label={isDadao ? msg.drive.atsAria : msg.drive.goatAria}
        className="flex min-w-0 flex-col gap-2 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2.5"
      >
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#8e959c]">
            {msg.drive.systemGroupLabel}
          </h3>
          <span
            className="font-mono-nums text-[11px] font-bold tracking-[0.04em]"
            style={{ color: systemAccent }}
          >
            {isDadao ? msg.drive.atsLabel : msg.drive.goatLabel}
          </span>
        </div>

        {isDadao ? (
          <>
            <div className="grid grid-cols-3 gap-1">
              {DADAO_MODES.map((mode) => {
                const active = dadaoMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    data-dadao-mode={mode.id}
                    onClick={() => onSelectDadaoMode(mode.id)}
                    aria-pressed={active}
                    className={`inline-flex cursor-pointer items-center justify-center whitespace-nowrap rounded-md border px-1.5 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                      active
                        ? 'bg-[#252b31] text-[#faf7f2]'
                        : 'border-transparent text-[#a3a7ad] hover:bg-white/[0.04] hover:text-[#f0ede6]'
                    }`}
                    style={
                      active
                        ? { borderColor: `${mode.accentHex}75`, color: mode.accentHex }
                        : undefined
                    }
                  >
                    {msg.drive.dadaoModes[mode.id].label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-dadao-assist="crawl"
                onClick={onToggleCrawlControl}
                aria-pressed={crawlControl}
                title={msg.drive.crawlTitle}
                className={`inline-flex cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                  crawlControl
                    ? 'border-[#34d399]/60 bg-[#162d25] text-[#86efac]'
                    : 'border-white/10 bg-[#0d0f12] text-[#b0b4ba] hover:bg-[#1e2329] hover:text-[#f7f4ee]'
                }`}
              >
                <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{msg.drive.crawlLabel}</span>
              </button>

              <button
                type="button"
                data-dadao-assist="tank-turn"
                onClick={onToggleTankTurn}
                aria-pressed={tankTurn}
                title={msg.drive.tankTurnTitle}
                className={`inline-flex cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                  tankTurn
                    ? 'border-[#f59e0b]/65 bg-[#2e2112] text-[#fde1a6]'
                    : 'border-white/10 bg-[#0d0f12] text-[#b0b4ba] hover:bg-[#1e2329] hover:text-[#f7f4ee]'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{msg.drive.tankTurnLabel}</span>
              </button>
            </div>
          </>
        ) : (
          <div className="grid grid-cols-4 gap-1">
            {GOAT_MODES.map((mode) => {
              const active = goatMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  data-goat-mode={mode.id}
                  onClick={() => onSelectGoatMode(mode.id)}
                  aria-pressed={active}
                  className={`inline-flex cursor-pointer items-center justify-center whitespace-nowrap rounded-md border px-1 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                    active
                      ? 'bg-[#252b31] text-[#faf7f2]'
                      : 'border-transparent text-[#a3a7ad] hover:bg-white/[0.04] hover:text-[#f0ede6]'
                  }`}
                  style={
                    active
                      ? { borderColor: `${mode.accentHex}75`, color: mode.accentHex }
                      : undefined
                  }
                >
                  {msg.drive.goatModes[mode.id].label}
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
});

const EnvironmentPanel = memo(function EnvironmentPanel({
  msg,
  targetBiome,
  isTransferring,
  progress,
  weights,
  timeOfDay,
  accentRing,
  onSelectBiome,
  onSetTimeOfDay,
}: {
  msg: I18nDict;
  targetBiome: BiomeTarget;
  isTransferring: boolean;
  progress: number;
  weights: { desert: number; forest: number; snow: number };
  timeOfDay: number;
  accentRing: string;
  onSelectBiome: (target: BiomeTarget) => void;
  onSetTimeOfDay: (hour: number) => void;
}) {
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  const desertPct = Math.round(weights.desert * 100);
  const forestPct = Math.round(weights.forest * 100);
  const snowPct = Math.round(weights.snow * 100);
  const targetLabel = msg.biomes.label[targetBiome];
  const weightSummary = `${msg.biomes.weightPrefix.desert} ${desertPct}% · ${msg.biomes.weightPrefix.forest} ${forestPct}% · ${msg.biomes.weightPrefix.snow} ${snowPct}%`;
  const timePhaseLabel = msg.time.preset[getTimePhaseId(timeOfDay)];

  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      <section className="flex min-w-0 flex-col gap-2 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2.5">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <h3 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#8e959c]">
            {msg.biomes.selectorAria}
          </h3>
          <span className="font-mono-nums text-[10px] text-[#8e959c]">
            {isTransferring ? `${pct}%` : timePhaseLabel}
          </span>
        </div>

        <div
          className="grid grid-cols-3 gap-1.5"
          role="group"
          aria-label={msg.biomes.selectorAria}
        >
          {BIOME_IDS.map((biomeId) => {
            const active = targetBiome === biomeId;
            const fullLabel = msg.biomes.label[biomeId];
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
                className={`inline-flex cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-1.5 py-2 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                  active
                    ? BIOME_ACTIVE_CHIP[biomeId]
                    : 'border-white/10 bg-[#0d0f12] text-[#a3a7ad] hover:text-[#f0ede6]'
                }`}
              >
                <BiomeIcon id={biomeId} className="h-3.5 w-3.5 shrink-0" />
                <span className="min-w-0 truncate">{fullLabel}</span>
              </button>
            );
          })}
        </div>

        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-white/8">
            <span
              className="h-full transition-[width] duration-300"
              style={{ width: `${desertPct}%`, backgroundColor: BIOME_ACCENT.desert }}
            />
            <span
              className="h-full transition-[width] duration-300"
              style={{ width: `${forestPct}%`, backgroundColor: BIOME_ACCENT.forest }}
            />
            <span
              className="h-full transition-[width] duration-300"
              style={{ width: `${snowPct}%`, backgroundColor: BIOME_ACCENT.snow }}
            />
          </div>
          {isTransferring ? (
            <div className="flex items-center gap-2">
              <span className="relative h-[3px] flex-1 overflow-hidden rounded-full bg-white/10">
                <span
                  className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-200"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: BIOME_ACCENT[targetBiome],
                    boxShadow: `0 0 8px ${BIOME_ACCENT[targetBiome]}`,
                  }}
                />
              </span>
              <span className="shrink-0 font-mono-nums text-[10px] text-[#c9ced4]">{pct}%</span>
            </div>
          ) : null}
          <span className="min-w-0 truncate text-[10px] text-[#8e959c]">
            {isTransferring ? msg.biomes.transferringTo(targetLabel) : weightSummary}
          </span>
        </div>
      </section>

      <section className="flex min-w-0 flex-col gap-2 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2.5">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <h3 className="min-w-0 truncate text-[10px] font-semibold uppercase tracking-[0.1em] text-[#8e959c]">
            {msg.time.sliderAria}
          </h3>
          <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-[#c9ced4]">
            {timePhaseLabel}
          </span>
        </div>

        <div className="flex min-w-0 items-center gap-2.5">
          <span className="w-12 shrink-0 font-mono-nums text-lg font-bold leading-none text-[#f3eee5]">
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
            className={`time-slider h-5 min-w-0 flex-1 rounded focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
          />
        </div>

        <div
          className="grid grid-cols-4 gap-1.5"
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
                className={`inline-flex cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-1.5 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                  active
                    ? 'border-white/15 bg-[#2a3036] text-[#f7f4ee]'
                    : 'border-white/8 bg-[#0d0f12] text-[#a3a7ad] hover:text-[#f0ede6]'
                }`}
              >
                <TimePresetIcon id={preset.id} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <p className="text-[10px] text-[#8e959c]">{msg.time.cycleHint}</p>
      </section>
    </div>
  );
});

// ============================================================================
// FLOATING CAPSULES — 6 camera presets + 5 quick scene toggles
// ============================================================================

const DockQuickControls = memo(function DockQuickControls({
  msg,
  cameraPreset,
  isCruising,
  campMode,
  weatherEnabled,
  lightsOn,
  audioEnabled,
  terrain,
  accentRing,
  density,
  onSelectCamera,
  onToggleCruise,
  onToggleCamp,
  onToggleWeather,
  onToggleLights,
  onToggleAudio,
}: {
  msg: I18nDict;
  cameraPreset: CameraPresetId;
  isCruising: boolean;
  campMode: boolean;
  weatherEnabled: boolean;
  lightsOn: boolean;
  audioEnabled: boolean;
  terrain: BiomeTarget;
  accentRing: string;
  density: QuickDensity;
  onSelectCamera: (preset: CameraPresetId) => void;
  onToggleCruise: () => void;
  onToggleCamp: () => void;
  onToggleWeather: () => void;
  onToggleLights: () => void;
  onToggleAudio: () => void;
}) {
  const showCameraLabel = density === 'medium' || density === 'full';
  const showToggleLabel = density === 'full';
  const iconOnlySize = density === 'mini' ? 'h-7 w-7' : 'h-8 w-8';
  const iconSize = density === 'mini' ? 'h-3 w-3' : 'h-3.5 w-3.5';

  const weatherActiveClass =
    terrain === 'snow'
      ? 'bg-[#1a2833] border-[#7ec8f2]/45 text-[#b7e0f7]'
      : terrain === 'forest'
        ? 'bg-[#1a2924] border-[#52a67c]/45 text-[#a9e4c5]'
        : 'bg-[#2c2218] border-[#df8a3c]/45 text-[#f7cca0]';

  const toggleClass = (active: boolean, activeClass: string) =>
    `inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
      showToggleLabel ? 'h-8 px-2.5 text-[11px]' : iconOnlySize
    } ${active ? activeClass : 'border-transparent text-[#a3a7ad] hover:bg-white/[0.06] hover:text-[#f0ede6]'}`;

  const cruiseLabel = isCruising ? msg.toggles.cruise : msg.toggles.parked;
  const soundLabel = msg.toggles.sound;

  return (
    <div className="flex shrink-0 flex-nowrap items-center gap-0.5 whitespace-nowrap">
      {CAMERA_PRESETS.map((preset) => {
        const active = cameraPreset === preset.id;
        const label = msg.cameras.preset[preset.id];
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => onSelectCamera(preset.id)}
            aria-pressed={active}
            aria-label={label}
            title={label}
            className={`inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
              showCameraLabel ? 'h-8 px-2.5 text-[11px]' : iconOnlySize
            } ${active ? 'bg-[#2a3036] text-[#f7f4ee]' : 'text-[#a3a7ad] hover:bg-white/[0.06] hover:text-[#f0ede6]'}`}
          >
            {showCameraLabel ? (
              <span>{label}</span>
            ) : (
              <CameraPresetIcon id={preset.id} className={iconSize} />
            )}
          </button>
        );
      })}

      <span className="mx-0.5 h-5 w-px shrink-0 bg-white/12" aria-hidden="true" />

      <button
        type="button"
        onClick={onToggleCruise}
        aria-pressed={isCruising}
        aria-label={cruiseLabel}
        title={cruiseLabel}
        className={toggleClass(
          isCruising,
          'border-white/16 bg-[#252b31] text-[#f7f4ee]',
        )}
      >
        {isCruising ? (
          <Pause className={iconSize} aria-hidden="true" />
        ) : (
          <Play className={iconSize} aria-hidden="true" />
        )}
        {showToggleLabel && <span>{cruiseLabel}</span>}
      </button>

      <button
        type="button"
        onClick={onToggleCamp}
        aria-pressed={campMode}
        aria-label={msg.toggles.camp}
        title={msg.toggles.camp}
        className={toggleClass(campMode, 'border-[#e89b48]/55 bg-[#2e2215] text-[#fad3a2]')}
      >
        <Tent className={iconSize} aria-hidden="true" />
        {showToggleLabel && <span>{msg.toggles.camp}</span>}
      </button>

      <button
        type="button"
        onClick={onToggleWeather}
        aria-pressed={weatherEnabled}
        aria-label={msg.toggles.weather}
        title={msg.toggles.weather}
        className={toggleClass(weatherEnabled, weatherActiveClass)}
      >
        <CloudSun className={iconSize} aria-hidden="true" />
        {showToggleLabel && <span>{msg.toggles.weather}</span>}
      </button>

      <button
        type="button"
        onClick={onToggleLights}
        aria-pressed={lightsOn}
        aria-label={msg.toggles.lights}
        title={msg.toggles.lights}
        className={toggleClass(lightsOn, 'border-[#d99c4a]/45 bg-[#2b261d] text-[#f7dca8]')}
      >
        <Lightbulb className={iconSize} aria-hidden="true" />
        {showToggleLabel && <span>{msg.toggles.lights}</span>}
      </button>

      <button
        type="button"
        onClick={onToggleAudio}
        aria-pressed={audioEnabled}
        aria-label={audioEnabled ? msg.toggles.muteAudioAria : msg.toggles.enableAudioAria}
        title={soundLabel}
        className={toggleClass(audioEnabled, 'border-white/16 bg-[#252b31] text-[#f7f4ee]')}
      >
        {audioEnabled ? (
          <Volume2 className={iconSize} aria-hidden="true" />
        ) : (
          <VolumeX className={iconSize} aria-hidden="true" />
        )}
        {showToggleLabel && <span>{soundLabel}</span>}
      </button>
    </div>
  );
});

const TouchDriveExpandButton = memo(function TouchDriveExpandButton({
  msg,
  onExpand,
}: {
  msg: I18nDict;
  onExpand: () => void;
}) {
  return (
    <div
      data-touch-expand
      className="pointer-events-auto fixed left-1/2 z-20 -translate-x-1/2"
      style={{ bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))' }}
    >
      <button
        type="button"
        onClick={onExpand}
        title={msg.dock.quickControls}
        aria-label={msg.dock.expandSheet}
        className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/12 bg-[#111418]/[0.93] px-3 text-xs font-semibold text-[#f7f4ee] shadow-[0_10px_26px_rgba(0,0,0,0.45)] transition-colors hover:bg-[#1f242a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a]"
      >
        <Camera className="h-3.5 w-3.5 text-[#e88a3a]" aria-hidden="true" />
        <span className="hidden sm:inline">{msg.dock.expandSheet}</span>
      </button>
    </div>
  );
});

const PortraitCollapsedCapsule = memo(function PortraitCollapsedCapsule({
  msg,
  cameraPreset,
  accentRing,
  onSelectCamera,
  onOpenConfigurator,
}: {
  msg: I18nDict;
  cameraPreset: CameraPresetId;
  accentRing: string;
  onSelectCamera: (preset: CameraPresetId) => void;
  onOpenConfigurator: () => void;
}) {
  const quickPresets: CameraPresetId[] = ['hero', 'chase', 'wheel'];
  return (
    <div
      data-portrait-capsule
      className="pointer-events-auto fixed z-20 flex h-[54px] items-center justify-between gap-1.5 rounded-full border border-white/12 bg-[#111418]/[0.93] px-2 shadow-[0_12px_32px_rgba(0,0,0,0.48)]"
      style={{
        left: 'calc(12px + env(safe-area-inset-left, 0px))',
        right: 'calc(12px + env(safe-area-inset-right, 0px))',
        bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))',
      }}
    >
      <div className="flex min-w-0 items-center gap-0.5">
        {quickPresets.map((preset) => {
          const active = cameraPreset === preset;
          const label = msg.cameras.preset[preset];
          return (
            <button
              key={preset}
              type="button"
              onClick={() => onSelectCamera(preset)}
              aria-pressed={active}
              aria-label={label}
              title={label}
              className={`inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                active ? 'bg-[#2a3036] text-[#f7f4ee]' : 'text-[#a3a7ad] hover:bg-white/[0.05] hover:text-[#f0ede6]'
              }`}
            >
              <CameraPresetIcon id={preset} className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        data-open-configurator="true"
        onClick={onOpenConfigurator}
        className={`inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-[#f08a58]/70 bg-[#d94e28] px-3 text-xs font-bold text-[#faf7f2] shadow-[0_4px_14px_rgba(217,78,40,0.38)] transition-colors hover:bg-[#e85a32] focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
      >
        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{msg.dock.openWorkbenchCompact}</span>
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
            className="pointer-events-none fixed top-0 left-0 right-0 z-20 border-b border-white/12 bg-[#080a0c]"
            style={{ height: letterboxBarY }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none fixed bottom-0 left-0 right-0 z-20 border-t border-white/12 bg-[#080a0c]"
            style={{ height: letterboxBarY }}
            aria-hidden="true"
          />
        </>
      )}
      {pillarboxBarX > 0 && (
        <>
          <div
            className="pointer-events-none fixed top-0 bottom-0 left-0 z-20 border-r border-white/12 bg-[#080a0c]"
            style={{ width: pillarboxBarX }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none fixed top-0 bottom-0 right-0 z-20 border-l border-white/12 bg-[#080a0c]"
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
            className={`pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/14 bg-[#111418]/[0.94] px-3 py-1.5 text-xs font-medium text-[#ece8df] shadow-lg hover:bg-[#1f242a] focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{msg.photo.showBar}</span>
          </button>
        </div>
      ) : (
        <div className="pointer-events-none fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] left-1/2 z-30 w-[min(780px,calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] -translate-x-1/2">
          <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-white/14 bg-[#111418]/[0.94] px-3.5 py-2.5 shadow-[0_14px_38px_rgba(0,0,0,0.62)]">
            <button
              type="button"
              onClick={onToggleFrozen}
              aria-pressed={photoFrozen}
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                photoFrozen
                  ? 'border-[#e88a3a]/60 bg-[#2a2319] text-[#ffd8a8]'
                  : 'border-white/12 bg-[#1d2227] text-[#f0ede6] hover:bg-[#272d34]'
              }`}
            >
              {photoFrozen ? (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{msg.photo.resume}</span>
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{msg.photo.freeze}</span>
                </>
              )}
            </button>

            <div className="flex min-w-[140px] flex-1 items-center gap-2">
              <span className="shrink-0 text-[11px] font-medium uppercase tracking-wider text-[#a5a8ad]">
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
                className={`fov-slider h-5 min-w-[72px] flex-1 rounded focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
              />
              <span className="w-8 shrink-0 text-right font-mono-nums text-xs text-[#e8e3d9]">
                {Math.round(cameraFov)}°
              </span>
            </div>

            <div
              className="flex shrink-0 items-center gap-0.5 rounded-lg border border-white/10 bg-[#0d0f12] p-0.5"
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
                    className={`shrink-0 cursor-pointer whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                      active ? 'bg-[#2a3036] text-[#f7f4ee]' : 'text-[#a3a7ad] hover:text-[#f0ede6]'
                    }`}
                  >
                    {msg.photo.aspect[aspectId]}
                  </button>
                );
              })}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleUiHidden}
                title={msg.photo.hideUiTitle}
                aria-label={msg.photo.hideUiAria}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs font-medium text-[#b0b4ba] transition-colors hover:bg-[#22272d] hover:text-[#f7f4ee] focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
              >
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{msg.photo.hideUi}</span>
              </button>

              <button
                type="button"
                onClick={onCapture}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#d94e28] px-3.5 py-1.5 text-xs font-semibold text-[#faf7f2] transition-colors hover:bg-[#e85a32] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a]"
              >
                {justCaptured ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{msg.photo.savedPng}</span>
                  </>
                ) : (
                  <>
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{msg.photo.capturePng}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onExit}
                title={msg.photo.exitTitle}
                aria-label={msg.photo.exitAria}
                className={`inline-flex cursor-pointer items-center justify-center rounded-lg border border-white/10 p-1.5 text-[#b0b4ba] transition-colors hover:bg-[#252b31] hover:text-[#f7f4ee] focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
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
  activeTab,
  onSelectTab,
  panelOpen,
  onPanelOpenChange,
  viewport,
  touchDriveVisible,
  onSheetHeightChange,
  photoUiHidden,
  inputControlMode,
  onTogglePhotoUiHidden,
  onSelectBiome,
  onSelectVehicle,
  onSelectCamera,
  onSelectDriveMode,
  onSelectInputControlMode,
  onSelectGoatMode,
  onSelectDadaoMode,
  onToggleCrawlControl,
  onToggleTankTurn,
  onToggleCruise,
  onToggleCamp,
  onTriggerHorn,
  onToggleLights,
  onToggleWeather,
  onToggleAudio,
  onSetTimeOfDay,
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
}: ControlDockProps) {
  const [photoAspect, setPhotoAspect] = useState<PhotoAspect>('full');
  const [justCaptured, setJustCaptured] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const captureTimerRef = useRef<number | null>(null);
  const sheetRef = useRef<HTMLElement | null>(null);

  const msg = getMessages(locale);
  const isPortraitMobile = isPortraitMobileViewport(viewport);
  const drawerWidth = getDrawerWidth(viewport);
  const short = viewport.h < 480;
  const compactHud = short || isPortraitMobile || viewport.w < 900;
  const panelVisible = panelOpen && !snapshot.photoMode;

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

  useEffect(() => {
    if (!isPortraitMobile || !panelVisible) {
      onSheetHeightChange(0);
      return undefined;
    }
    const el = sheetRef.current;
    if (!el) return undefined;
    const report = () => onSheetHeightChange(Math.round(el.getBoundingClientRect().height));
    report();
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isPortraitMobile, panelVisible, activeTab, onSheetHeightChange]);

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
  const activePowertrain = snapshot.dadaoPowertrain ?? 'diesel-25t';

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

  const handleCollapsePanel = useCallback(() => {
    onPanelOpenChange(false);
  }, [onPanelOpenChange]);

  const handleToggleWorkbench = useCallback(() => {
    onPanelOpenChange(!panelOpen);
  }, [onPanelOpenChange, panelOpen]);

  const handleOpenConfigurator = useCallback(() => {
    onSelectTab('configurator');
    onPanelOpenChange(true);
  }, [onSelectTab, onPanelOpenChange]);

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
      <div data-bronco-control-dock className="pointer-events-none fixed inset-0 z-20">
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
      </div>
    );
  }

  const configuratorPanel = (
    <ConfiguratorPanel
      config={snapshot.config}
      campMode={snapshot.campMode}
      msg={msg}
      accentColor={accentHex}
      viewMode={snapshot.viewMode}
      testDrivePhase={snapshot.testDrivePhase}
      shareState={shareState}
      shareFallbackUrl={shareFallbackUrl}
      cardState={cardState}
      onChangeLicensePlate={onChangeLicensePlate}
      onPatchConfig={onPatchConfig}
      onResetConfig={onResetConfig}
      onShareConfig={onShareConfig}
      onExportConfigCard={onExportConfigCard}
      onStartTestDrive={onStartTestDrive}
      onCancelTestDrive={onCancelTestDrive}
    />
  );

  const drivePanel = (
    <DrivePanel
      msg={msg}
      vehicle={activeVehicle}
      driveMode={snapshot.driveMode}
      inputControlMode={inputControlMode}
      goatMode={snapshot.goatMode}
      dadaoMode={activeDadaoMode}
      crawlControl={crawlControl}
      tankTurn={tankTurn}
      accentRing={accentRing}
      onSelectDriveMode={onSelectDriveMode}
      onSelectInputControlMode={onSelectInputControlMode}
      onSelectGoatMode={onSelectGoatMode}
      onSelectDadaoMode={onSelectDadaoMode}
      onToggleCrawlControl={onToggleCrawlControl}
      onToggleTankTurn={onToggleTankTurn}
      onTriggerHorn={onTriggerHorn}
    />
  );

  const environmentPanel = (
    <EnvironmentPanel
      msg={msg}
      targetBiome={snapshot.targetBiome}
      isTransferring={snapshot.isTransferring}
      progress={weights[snapshot.targetBiome]}
      weights={weights}
      timeOfDay={snapshot.timeOfDay}
      accentRing={accentRing}
      onSelectBiome={onSelectBiome}
      onSetTimeOfDay={onSetTimeOfDay}
    />
  );

  const capsuleAvailable = viewport.w - (panelVisible && !isPortraitMobile ? drawerWidth + 24 : 24);
  const capsuleDensity: QuickDensity =
    capsuleAvailable < 600 || short ? 'compact' : capsuleAvailable < 900 ? 'medium' : 'full';

  const quickControlsProps = {
    msg,
    cameraPreset: snapshot.cameraPreset,
    isCruising: snapshot.isCruising,
    campMode: snapshot.campMode,
    weatherEnabled: snapshot.weatherEnabled,
    lightsOn: snapshot.lightsOn,
    audioEnabled: snapshot.audioEnabled,
    terrain: activeBiome,
    accentRing,
    onSelectCamera,
    onToggleCruise,
    onToggleCamp,
    onToggleWeather,
    onToggleLights,
    onToggleAudio,
  };

  return (
    <div data-bronco-control-dock className="pointer-events-none fixed inset-0 z-20">
      {/* Top HUD: status (left) vs telemetry + utility strip (right) */}
      <div
        data-top-hud
        className={`pointer-events-none fixed inset-x-0 top-0 z-20 flex ${
          isPortraitMobile
            ? 'flex-col gap-1.5 pl-[calc(12px+env(safe-area-inset-left,0px))] pr-[calc(12px+env(safe-area-inset-right,0px))]'
            : 'flex-row items-start justify-between gap-2 pl-[calc(16px+env(safe-area-inset-left,0px))] sm:pl-[calc(24px+env(safe-area-inset-left,0px))]'
        } ${
          short
            ? 'pt-[calc(8px+env(safe-area-inset-top,0px))]'
            : isPortraitMobile
              ? 'pt-[calc(10px+env(safe-area-inset-top,0px))]'
              : 'pt-[calc(12px+env(safe-area-inset-top,0px))] sm:pt-[calc(20px+env(safe-area-inset-top,0px))]'
        }`}
      >
        <BrandLockup
          title={msg.brand.title}
          vehicleName={msg.brand.vehicleSubtitle[activeVehicle]}
          accentHex={accentHex}
          contextLine={contextLine}
          compact={compactHud || viewport.w < 1200}
        />

        <aside
          data-top-telemetry
          aria-label={msg.telemetry.ariaLabel}
          className={`flex min-w-0 max-w-full shrink-0 flex-col gap-1.5 ${
            isPortraitMobile ? 'items-start' : 'items-end'
          }`}
          style={
            isPortraitMobile
              ? undefined
              : {
                  marginRight: panelVisible
                    ? `calc(${drawerWidth + 24}px + env(safe-area-inset-right, 0px))`
                    : `calc(${short ? 16 : 24}px + env(safe-area-inset-right, 0px))`,
                  transition: 'margin-right 300ms cubic-bezier(0.16, 1, 0.3, 1)',
                }
          }
        >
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
            compact={compactHud}
          />
          <UtilityStrip
            msg={msg}
            locale={locale}
            accentRing={accentRing}
            compact={compactHud}
            panelOpen={panelOpen}
            onToggleLocale={onToggleLocale}
            onEnterPhotoMode={handleEnterPhotoMode}
            onOpenGuide={onOpenGuide}
            onToggleWorkbench={handleToggleWorkbench}
          />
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

      {/* Right workbench drawer (desktop / iPad / phone landscape) */}
      {!isPortraitMobile && panelVisible && (
        <aside
          data-workbench-drawer
          aria-label={msg.dock.openWorkbench}
          className="pointer-events-auto fixed z-20 flex min-h-0 flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#111418]/[0.95] shadow-[0_24px_64px_rgba(0,0,0,0.55),0_4px_16px_rgba(0,0,0,0.35)]"
          style={{
            top: 12,
            right: 'calc(12px + env(safe-area-inset-right, 0px))',
            bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))',
            width: drawerWidth,
          }}
        >
          <WorkbenchHeader
            msg={msg}
            activeVehicle={activeVehicle}
            activeTab={activeTab}
            compact={drawerWidth < 320}
            showHandle={false}
            accentRing={accentRing}
            onSelectVehicle={onSelectVehicle}
            onSelectTab={onSelectTab}
            onCollapse={handleCollapsePanel}
          />
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {activeTab === 'configurator' ? (
              configuratorPanel
            ) : (
              <div className="workbench-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-3">
                {activeTab === 'drive' ? drivePanel : environmentPanel}
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Portrait bottom sheet (expanded) */}
      {isPortraitMobile && panelVisible && (
        <section
          ref={sheetRef}
          data-workbench-sheet
          aria-label={msg.dock.openWorkbench}
          className="pointer-events-auto fixed z-30 flex max-h-[46vh] min-h-0 flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#111418]/[0.96] shadow-[0_20px_54px_rgba(0,0,0,0.58),0_4px_14px_rgba(0,0,0,0.4)]"
          style={{
            left: 'calc(8px + env(safe-area-inset-left, 0px))',
            right: 'calc(8px + env(safe-area-inset-right, 0px))',
            bottom: 'calc(8px + env(safe-area-inset-bottom, 0px))',
          }}
        >
          <WorkbenchHeader
            msg={msg}
            activeVehicle={activeVehicle}
            activeTab={activeTab}
            compact={viewport.w < 420}
            showHandle
            accentRing={accentRing}
            onSelectVehicle={onSelectVehicle}
            onSelectTab={onSelectTab}
            onCollapse={handleCollapsePanel}
          />
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {activeTab === 'configurator' ? (
              configuratorPanel
            ) : (
              <>
                <div className="workbench-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-3">
                  {activeTab === 'drive' ? drivePanel : environmentPanel}
                </div>
                <div className="shrink-0 border-t border-white/8 px-2 py-2">
                  <div className="no-scrollbar flex items-center justify-center overflow-x-auto">
                    <DockQuickControls {...quickControlsProps} density="mini" />
                  </div>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* Bottom floating capsule (desktop / iPad / phone landscape) */}
      {!isPortraitMobile &&
        (touchDriveVisible ? (
          <TouchDriveExpandButton msg={msg} onExpand={() => onPanelOpenChange(true)} />
        ) : (
          <div
            data-quick-capsule
            className="pointer-events-auto fixed z-20 -translate-x-1/2 transition-[left] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
            style={{
              left:
                panelVisible && !isPortraitMobile
                  ? `calc(50% - ${drawerWidth / 2}px)`
                  : '50%',
              bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))',
              maxWidth: `calc(100vw - ${
                panelVisible && !isPortraitMobile ? drawerWidth + 36 : 24
              }px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px))`,
            }}
          >
            <div className="flex h-11 items-center rounded-full border border-white/12 bg-[#111418]/[0.93] px-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.48)]">
              <DockQuickControls {...quickControlsProps} density={capsuleDensity} />
            </div>
          </div>
        ))}

      {/* Portrait bottom capsule / touch-drive collapsed button (sheet closed) */}
      {isPortraitMobile &&
        !panelVisible &&
        (touchDriveVisible ? (
          <TouchDriveExpandButton msg={msg} onExpand={() => onPanelOpenChange(true)} />
        ) : (
          <PortraitCollapsedCapsule
            msg={msg}
            cameraPreset={snapshot.cameraPreset}
            accentRing={accentRing}
            onSelectCamera={onSelectCamera}
            onOpenConfigurator={handleOpenConfigurator}
          />
        ))}
    </div>
  );
});
