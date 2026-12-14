import { useEffect, useMemo, useRef, useState } from 'react';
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
  Pause,
  Play,
  RotateCcw,
  Snowflake,
  Sun,
  Sunrise,
  Sunset,
  Tent,
  Trees,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import {
  BRONCO_PAINTS,
  CAMERA_PRESETS,
  DADAO_MODES,
  DADAO_MODE_MAP,
  DADAO_PAINTS,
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
import { getMessages, type Locale } from '../utils/i18n';

interface ControlDockProps {
  locale: Locale;
  onToggleLocale: () => void;
  snapshot: SceneSnapshot;
  collapsed: boolean;
  photoUiHidden: boolean;
  inputControlMode: InputControlMode;
  onToggleCollapse: () => void;
  onTogglePhotoUiHidden: () => void;
  onTriggerTransfer: (target?: BiomeTarget) => void;
  onSelectBiome: (target: BiomeTarget) => void;
  onSelectVehicle: (id: VehicleId) => void;
  onScrubBiome: (value: number) => void;
  onSelectPaint: (paintId: string) => void;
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
  onToggleRoof: () => void;
  onToggleDoors: () => void;
  onChangeLicensePlate: (text: string) => void;
  onSetPhotoMode: (active: boolean) => void;
  onTogglePhotoFrozen: () => void;
  onChangeCameraFov: (fov: number) => void;
  onCaptureScreenshot: (aspect: PhotoAspect) => void;
  onOpenGuide: () => void;
}

type DockTabId = 'drive' | 'world' | 'garage';

const DOCK_TAB_IDS: DockTabId[] = ['drive', 'world', 'garage'];

const PHOTO_ASPECT_IDS: PhotoAspect[] = ['full', '16:9', '21:9'];

const BIOME_IDS: BiomeTarget[] = ['desert', 'forest', 'snow'];

const IMPACT_WINDOW_MS = 1500;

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

export function ControlDock({
  locale,
  onToggleLocale,
  snapshot,
  collapsed,
  photoUiHidden,
  inputControlMode,
  onToggleCollapse,
  onTogglePhotoUiHidden,
  onTriggerTransfer,
  onSelectBiome,
  onSelectVehicle,
  onScrubBiome: _onScrubBiome,
  onSelectPaint,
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
  onToggleRoof,
  onToggleDoors,
  onChangeLicensePlate,
  onSetPhotoMode,
  onTogglePhotoFrozen,
  onChangeCameraFov,
  onCaptureScreenshot,
  onOpenGuide,
}: ControlDockProps) {
  const [activeTab, setActiveTab] = useState<DockTabId>('drive');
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
  const accentRing = isSnowDominant ? 'focus-visible:ring-[#7ec8f2]' : 'focus-visible:ring-[#e88a3a]';
  const accentHex = isSnowDominant ? '#7ec8f2' : '#e88a3a';
  const formattedTime = formatHour(snapshot.timeOfDay);
  const timePhaseLabel = msg.time.preset[getTimePhaseId(snapshot.timeOfDay)];
  const activeGoat = GOAT_MODE_MAP[snapshot.goatMode];
  const activeVehicle: VehicleId = snapshot.activeVehicle ?? 'bronco';
  const isDadao = activeVehicle === 'dadao';
  const activeDadaoMode: DadaoModeId = snapshot.dadaoMode ?? 'eco';
  const activeDadao = DADAO_MODE_MAP[activeDadaoMode];
  const crawlControl = Boolean(snapshot.crawlControl);
  const tankTurn = Boolean(snapshot.tankTurn);
  const paintList = isDadao ? DADAO_PAINTS : BRONCO_PAINTS;
  const vehicleSubtitle = msg.brand.vehicleSubtitle[activeVehicle];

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

  const pitchSign = snapshot.pitchDeg > 0 ? '+' : '';
  const rollSign = snapshot.rollDeg > 0 ? '+' : '';
  const impactFade = impactVisible
    ? Math.max(0, 1 - impactAge / IMPACT_WINDOW_MS)
    : 0;
  const impactLabel = impact
    ? msg.telemetry.impacts[impact.kind] ?? msg.telemetry.impactFallback
    : '';
  const impactIntensity = Math.round(Math.min(1, Math.max(0, impact?.intensity ?? 0)) * 100);

  const handleCapture = () => {
    onCaptureScreenshot(photoAspect);
    setJustCaptured(true);
    if (captureTimerRef.current !== null) {
      window.clearTimeout(captureTimerRef.current);
    }
    captureTimerRef.current = window.setTimeout(() => {
      captureTimerRef.current = null;
      setJustCaptured(false);
    }, 1200);
  };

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

  const BiomeSegment = ({ compact = false }: { compact?: boolean }) => (
    <div
      className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/10 shrink-0"
      role="group"
      aria-label={msg.biomes.selectorAria}
    >
      {BIOME_IDS.map((biomeId) => {
        const label = compact ? msg.biomes.short[biomeId] : msg.biomes.label[biomeId];
        const fullLabel = msg.biomes.label[biomeId];
        const active =
          snapshot.targetBiome === biomeId || (!snapshot.isTransferring && activeBiome === biomeId);
        const transferringHere = snapshot.isTransferring && snapshot.targetBiome === biomeId;
        return (
          <button
            key={biomeId}
            type="button"
            onClick={() => onSelectBiome(biomeId)}
            aria-pressed={active || transferringHere}
            title={
              transferringHere
                ? msg.biomes.transferringTo(fullLabel)
                : msg.biomes.transferTo(fullLabel)
            }
            className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none ${accentRing} ${
              active || transferringHere
                ? biomeId === 'snow'
                  ? 'bg-[#1a2833] text-[#7ec8f2] border border-[#7ec8f2]/45'
                  : biomeId === 'forest'
                    ? 'bg-[#1a2924] text-[#a9e4c5] border border-[#52a67c]/45'
                    : 'bg-[#2b2319] text-[#f9d1a0] border border-[#d94e28]/45'
                : 'text-[#a3a7ad] hover:text-[#f0ede6] border border-transparent'
            }`}
          >
            <BiomeIcon id={biomeId} className="w-3 h-3" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );

  const VehicleSegment = ({ compact = false }: { compact?: boolean }) => (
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
            className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none ${accentRing} ${
              active
                ? 'bg-[#d94e28] text-[#faf7f2]'
                : 'text-[#a3a7ad] hover:text-[#f0ede6]'
            }`}
          >
            {compact ? labels.compact : labels.full}
          </button>
        );
      })}
    </div>
  );

  // =========================================================================
  // PHOTO MODE OVERLAY (Letterbox Guides + Minimal Floating Photo Bar)
  // =========================================================================
  if (snapshot.photoMode) {
    return (
      <>
        {/* Visual Aspect-Ratio Letterbox / Pillarbox Bars */}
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
              onClick={onTogglePhotoUiHidden}
              className={`pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#ece8df] bg-[#111418]/[0.94] border border-white/14 hover:bg-[#1f242a] shadow-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{msg.photo.showBar}</span>
            </button>
          </div>
        ) : (
          <div className="pointer-events-none fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] left-1/2 z-30 -translate-x-1/2 w-[min(780px,calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))]">
            <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-[#111418]/[0.94] border border-white/14 px-3.5 py-2.5 shadow-[0_14px_38px_rgba(0,0,0,0.62)]">
              {/* Freeze / Resume Action Toggle */}
              <button
                type="button"
                onClick={onTogglePhotoFrozen}
                aria-pressed={snapshot.photoFrozen}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                  snapshot.photoFrozen
                    ? 'bg-[#2a2319] border-[#e88a3a]/60 text-[#ffd8a8]'
                    : 'bg-[#1d2227] border-white/12 text-[#f0ede6] hover:bg-[#272d34]'
                }`}
              >
                {snapshot.photoFrozen ? (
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

              {/* Camera FOV Slider */}
              <div className="flex items-center gap-2 flex-1 min-w-[140px]">
                <span className="text-[11px] font-medium text-[#a5a8ad] uppercase tracking-wider shrink-0">
                  {msg.photo.fovLabel}
                </span>
                <input
                  type="range"
                  min={24}
                  max={72}
                  step={1}
                  value={snapshot.cameraFov}
                  onChange={(e) => onChangeCameraFov(Number(e.target.value))}
                  aria-label={msg.photo.fovAria}
                  className={`fov-slider flex-1 min-w-[72px] h-5 focus-visible:outline-none focus-visible:ring-2 ${accentRing} rounded`}
                />
                <span className="font-mono-nums text-xs text-[#e8e3d9] w-8 text-right shrink-0">
                  {Math.round(snapshot.cameraFov)}°
                </span>
              </div>

              {/* Aspect Ratio Selector */}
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
                      onClick={() => setPhotoAspect(aspectId)}
                      aria-pressed={active}
                      className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                        active
                          ? 'bg-[#2a3036] text-[#f7f4ee]'
                          : 'text-[#a3a7ad] hover:text-[#f0ede6]'
                      }`}
                    >
                      {msg.photo.aspect[aspectId]}
                    </button>
                  );
                })}
              </div>

              {/* Hide UI, Capture PNG & Exit */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onTogglePhotoUiHidden}
                  title={msg.photo.hideUiTitle}
                  aria-label={msg.photo.hideUiAria}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee] hover:bg-[#22272d] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
                >
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{msg.photo.hideUi}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCapture}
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
                  onClick={() => onSetPhotoMode(false)}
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
  }

  // =========================================================================
  // STANDARD JMC OFFROAD HUD + COLLAPSIBLE TABBED BOTTOM CONTROL DOCK
  // =========================================================================
  return (
    <>
      {/* Top HUD Bar: stacks vertically below sm: to prevent header/telemetry overlap on narrow phones */}
      <div className="pointer-events-none fixed top-0 inset-x-0 z-20 flex flex-col gap-2 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] pl-[calc(1rem+env(safe-area-inset-left,0px))] pr-[calc(1rem+env(safe-area-inset-right,0px))] sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:pt-[calc(1.25rem+env(safe-area-inset-top,0px))] sm:pl-[calc(1.5rem+env(safe-area-inset-left,0px))] sm:pr-[calc(1.5rem+env(safe-area-inset-right,0px))]">
        {/* Minimal Top-Left Brand Lockup */}
        <header className="flex flex-col gap-0.5 min-w-0 max-w-full sm:max-w-[min(480px,52vw)]">
          <h1 className="font-display text-[15px] sm:text-[22px] font-bold tracking-[0.03em] text-[#f7f4ee] leading-tight drop-shadow-[0_2px_8px_rgba(0,0,0,0.55)] truncate">
            {msg.brand.title}
          </h1>
          <p className="text-[11px] sm:text-xs font-medium text-[#e8e3d9]/85 tracking-[0.02em] drop-shadow-[0_1px_6px_rgba(0,0,0,0.65)] truncate">
            <span style={{ color: accentHex }}>{vehicleSubtitle}</span>{' '}
            <span aria-hidden="true">·</span> {activeBiomeLabel}{' '}
            <span aria-hidden="true">·</span> {formattedTime}{' '}
            <span className="hidden sm:inline" aria-hidden="true">
              ·
            </span>{' '}
            <span className="hidden sm:inline">{interactionHint}</span>
          </p>
        </header>

        {/* Compact Top-Right Telemetry HUD (Zero backdrop-filter over WebGL) */}
        <aside
          aria-label={msg.telemetry.ariaLabel}
          className="flex flex-col items-start sm:items-end gap-1.5 shrink-0 max-w-full"
        >
          <div className="rounded-xl bg-[#111418]/[0.94] border border-white/12 px-2.5 sm:px-3.5 py-1.5 sm:py-2 shadow-[0_10px_28px_rgba(0,0,0,0.45)] flex flex-wrap items-center gap-x-2.5 sm:gap-x-3 gap-y-1 max-w-full">
            {/* Speed */}
            <div className="flex items-baseline gap-1 shrink-0">
              <span className="font-mono-nums text-base sm:text-lg font-bold leading-none text-[#f7f4ee]">
                {snapshot.speedKmh}
              </span>
              <span className="text-[10px] font-medium uppercase tracking-wider text-[#9ea4ab]">
                {msg.telemetry.speedUnit}
              </span>
            </div>

            <span className="h-4 w-px bg-white/12 shrink-0" aria-hidden="true" />

            {/* Pitch & Roll */}
            <div className="flex items-center gap-2 sm:gap-2.5 text-[10px] sm:text-[11px] font-mono-nums text-[#d6d2c8] shrink-0">
              <span title={msg.telemetry.pitchTitle}>
                <span className="text-[#8e959c] mr-1">{msg.telemetry.pitchLabel}</span>
                {pitchSign}
                {snapshot.pitchDeg}°
              </span>
              <span title={msg.telemetry.rollTitle}>
                <span className="text-[#8e959c] mr-1">{msg.telemetry.rollLabel}</span>
                {rollSign}
                {snapshot.rollDeg}°
              </span>
            </div>

            <span className="h-4 w-px bg-white/12 shrink-0" aria-hidden="true" />

            {/* Vehicle-Specific Mode Badges (G.O.A.T. on Bronco | ATS + Crawl + Tank Turn on Dadao) */}
            <div className="flex items-center gap-1 shrink-0" data-telemetry-mode-badges>
              {isDadao ? (
                <>
                  <span
                    className="font-mono-nums text-[10px] sm:text-[11px] font-bold tracking-[0.06em] px-1.5 py-0.5 rounded bg-white/6 whitespace-nowrap"
                    style={{ color: activeDadao.accentHex }}
                  >
                    {msg.drive.dadaoModes[activeDadaoMode].badge}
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
                  className="font-mono-nums text-[10px] sm:text-[11px] font-bold tracking-[0.06em] px-1.5 py-0.5 rounded bg-white/6 whitespace-nowrap"
                  style={{ color: activeGoat.accentHex }}
                >
                  {msg.drive.goatModes[snapshot.goatMode].badge}
                </span>
              )}
            </div>
          </div>

          {/* Non-intrusive collision feedback — sits under telemetry, never over header/joystick */}
          {impactVisible && (
            <div
              className="rounded-lg bg-[#1a1210]/[0.94] border border-[#d94e28]/45 px-2.5 py-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.4)] min-w-[148px] max-w-[220px]"
              style={{ opacity: 0.35 + impactFade * 0.65 }}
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

          {/* Manual Driving Key Hints (only relevant in keyboard input mode) */}
          {snapshot.driveMode === 'manual' && inputControlMode === 'keyboard' && (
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

          {/* Camp Deployed Status Line */}
          {snapshot.campMode && (
            <div className="rounded-lg bg-[#1c1813]/[0.94] border border-[#d99c4a]/35 px-2.5 py-1 text-[11px] font-medium text-[#f5cca0] shadow-[0_6px_18px_rgba(0,0,0,0.38)]">
              {msg.telemetry.campDeployed[activeVehicle]}
            </div>
          )}
        </aside>
      </div>

      {/* Unified Collapsible Bottom Control Dock (Solid/RGBA — Zero backdrop-filter over WebGL) */}
      <div
        data-bronco-control-dock
        className={`pointer-events-none fixed bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] left-1/2 z-20 w-[min(980px,calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] -translate-x-1/2 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          collapsed
            ? 'translate-y-[calc(100%+18px+env(safe-area-inset-bottom,0px))]'
            : 'translate-y-0'
        }`}
      >
        {/* Attached Collapse / Expand Handle */}
        <div className="flex justify-center mb-1.5">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-expanded={!collapsed}
            aria-label={collapsed ? msg.toggles.showControls : msg.toggles.hideControls}
            className={`pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-t-lg text-xs font-medium text-[#ece8df] bg-[#111418]/[0.94] border border-white/12 hover:bg-[#1e2328] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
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

        {/* Compact Tabbed Dock Container */}
        <div className="pointer-events-auto rounded-xl bg-[#111418]/[0.94] border border-white/12 px-3 sm:px-4 py-2.5 shadow-[0_14px_38px_rgba(0,0,0,0.52)]">
          {/* Row 1: Vehicle + 3-Biome Selector + Cycle + Lang Toggle + Photo/Guide */}
          <div className="flex flex-col gap-2 pb-2 border-b border-white/10">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <VehicleSegment compact={viewport.w < 460} />
              <BiomeSegment compact={viewport.w < 460} />

              <button
                type="button"
                onClick={() => onTriggerTransfer()}
                title={msg.biomes.cycleTitle}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#faf7f2] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-[#111418] ${
                  snapshot.isTransferring
                    ? 'bg-[#2a3036] focus-visible:ring-[#e88a3a]'
                    : activeBiome === 'snow'
                      ? 'bg-[#2a6a8a] hover:bg-[#3580a4] focus-visible:ring-[#7ec8f2]'
                      : activeBiome === 'forest'
                        ? 'bg-[#2c6e4e] hover:bg-[#35825d] focus-visible:ring-[#58b885]'
                        : 'bg-[#d94e28] hover:bg-[#e85a32] focus-visible:ring-[#e88a3a]'
                }`}
              >
                <BiomeIcon id={snapshot.isTransferring ? snapshot.targetBiome : activeBiome} />
                <span className="hidden xs:inline sm:inline">
                  {snapshot.isTransferring
                    ? `→ ${msg.biomes.label[snapshot.targetBiome]}`
                    : msg.biomes.cycleLabel}
                </span>
              </button>

              <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                {/* 1-Click 中 / EN Bilingual Toggle */}
                <button
                  type="button"
                  data-locale-toggle
                  onClick={onToggleLocale}
                  title={msg.localeToggle.switchToTitle}
                  aria-label={msg.localeToggle.ariaLabel}
                  className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold border border-white/12 bg-[#1a1f24] hover:bg-[#262d34] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
                >
                  <span className={locale === 'zh' ? 'text-[#f7f4ee]' : 'text-[#848a91]'}>中</span>
                  <span className="text-white/25">/</span>
                  <span className={locale === 'en' ? 'text-[#f7f4ee]' : 'text-[#848a91]'}>EN</span>
                </button>

                <button
                  type="button"
                  onClick={() => onSetPhotoMode(true)}
                  title={msg.toggles.photoTitle}
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold border border-white/16 bg-[#242a31] hover:bg-[#2f3740] text-[#f7f4ee] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{msg.toggles.photo}</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenGuide}
                  title={msg.toggles.guideTitle}
                  aria-label={msg.toggles.guideAria}
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-white/12 bg-[#1a1f24] hover:bg-[#262d34] hover:border-[#e88a3a]/45 text-[#d6d2c8] hover:text-[#f7f4ee] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
                >
                  <CircleHelp className="w-3.5 h-3.5 text-[#e88a3a]" aria-hidden="true" />
                  <span className="hidden sm:inline">{msg.toggles.guide}</span>
                </button>
              </div>
            </div>

            {/* Compact 3-biome weight bar — fits phone portrait without overflow */}
            <div className="flex items-center gap-2 min-w-0" aria-label={msg.biomes.weightsAria}>
              <div className="flex-1 min-w-0 h-2 rounded-full overflow-hidden flex bg-[#0d0f12] border border-white/10">
                <div
                  className="h-full bg-[#d94e28] transition-[width] duration-200"
                  style={{ width: `${desertPct}%` }}
                  title={`${msg.biomes.label.desert} ${desertPct}%`}
                />
                <div
                  className="h-full bg-[#52a67c] transition-[width] duration-200"
                  style={{ width: `${forestPct}%` }}
                  title={`${msg.biomes.label.forest} ${forestPct}%`}
                />
                <div
                  className="h-full bg-[#7ec8f2] transition-[width] duration-200"
                  style={{ width: `${snowPct}%` }}
                  title={`${msg.biomes.label.snow} ${snowPct}%`}
                />
              </div>
              <span className="font-mono-nums text-[10px] sm:text-[11px] text-[#b8bec5] whitespace-nowrap shrink-0 tabular-nums">
                <span className="text-[#e4a66a]">{desertPct}</span>
                <span className="text-white/25 mx-0.5">/</span>
                <span className="text-[#7ac79c]">{forestPct}</span>
                <span className="text-white/25 mx-0.5">/</span>
                <span className="text-[#7ec8f2]">{snowPct}</span>
              </span>
            </div>
          </div>

          {/* Row 2: Category Tabs (Drive | World | Garage) + Contextual Controls */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2 border-b border-white/8">
            {/* Compact Tab Selector */}
            <div
              className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/10 shrink-0"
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
                    onClick={() => setActiveTab(tabId)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                      active
                        ? 'bg-[#2a3036] text-[#f7f4ee]'
                        : 'text-[#8f959d] hover:text-[#e6e2d8]'
                    }`}
                  >
                    {msg.tabs[tabId]}
                  </button>
                );
              })}
            </div>

            {/* Active Tab Panel */}
            {activeTab === 'drive' && (
              <div className="flex flex-wrap items-center justify-end gap-x-2.5 gap-y-2 flex-1 min-w-0">
                {/* Autopilot / Manual Drive Mode Switch */}
                <div
                  className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 shrink-0"
                  role="group"
                  aria-label={msg.drive.modeAria}
                >
                  {(['autopilot', 'manual'] as const).map((mode) => {
                    const active = snapshot.driveMode === mode;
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

                {/* Keyboard / Virtual Pad Input Switch (V) */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[11px] font-mono-nums uppercase tracking-[0.06em] text-[#9ea4ab] hidden xl:inline">
                    {msg.drive.inputLabel}
                  </span>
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
                            active
                              ? 'bg-[#2a3036] text-[#f7f4ee]'
                              : 'text-[#a3a7ad] hover:text-[#f0ede6]'
                          }`}
                        >
                          <mode.Icon className="w-3 h-3" aria-hidden="true" />
                          {mode.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Vehicle-Exclusive Terrain Drive Mode Controls */}
                {isDadao ? (
                  <div
                    className="flex flex-wrap items-center gap-1.5 max-w-full"
                    data-drive-system="ats"
                  >
                    {/* JMC Dadao ATS 6-Mode Dial */}
                    <div className="flex items-center gap-1.5 max-w-full">
                      <span className="text-[11px] font-mono-nums font-semibold tracking-[0.04em] text-[#9ea4ab] hidden lg:inline whitespace-nowrap shrink-0">
                        {msg.drive.atsLabel}
                      </span>
                      <div
                        className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 overflow-x-auto max-w-full"
                        role="group"
                        aria-label={msg.drive.atsAria}
                      >
                        {DADAO_MODES.map((mode) => {
                          const active = activeDadaoMode === mode.id;
                          return (
                            <button
                              key={mode.id}
                              type="button"
                              data-dadao-mode={mode.id}
                              onClick={() => onSelectDadaoMode(mode.id)}
                              aria-pressed={active}
                              className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                                active
                                  ? 'bg-[#252b31] text-[#faf7f2] border border-white/14'
                                  : 'text-[#a3a7ad] hover:text-[#f0ede6] border border-transparent'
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
                    </div>

                    {/* Dadao Crawl Control & Tank Turn Toggles */}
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
                  </div>
                ) : (
                  /* Ford Bronco Exclusive G.O.A.T. Modes Segmented Dial */
                  <div className="flex items-center gap-2 shrink-0" data-drive-system="goat">
                    <span className="text-[11px] font-mono-nums uppercase tracking-[0.06em] text-[#9ea4ab] hidden md:inline">
                      {msg.drive.goatLabel}
                    </span>
                    <div
                      className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 shrink-0"
                      role="group"
                      aria-label={msg.drive.goatAria}
                    >
                      {GOAT_MODES.map((mode) => {
                        const active = snapshot.goatMode === mode.id;
                        return (
                          <button
                            key={mode.id}
                            type="button"
                            data-goat-mode={mode.id}
                            onClick={() => onSelectGoatMode(mode.id)}
                            aria-pressed={active}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                              active
                                ? 'bg-[#252b31] text-[#faf7f2] border border-white/14'
                                : 'text-[#a3a7ad] hover:text-[#f0ede6] border border-transparent'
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
                  </div>
                )}

                {/* JMC Dual-Tone Horn */}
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
            )}

            {activeTab === 'world' && (
              <div className="flex flex-wrap items-center justify-end gap-2.5 flex-1 min-w-[220px]">
                <BiomeSegment compact />
                <span className="font-mono-nums text-xs font-semibold text-[#f3eee5] w-11 shrink-0">
                  {formattedTime}
                </span>
                <input
                  type="range"
                  min={0}
                  max={23.95}
                  step={0.05}
                  value={snapshot.timeOfDay}
                  onChange={(e) => onSetTimeOfDay(Number(e.target.value))}
                  aria-label={msg.time.sliderAria}
                  className={`time-slider flex-1 min-w-[80px] max-w-[220px] h-5 focus-visible:outline-none focus-visible:ring-2 ${accentRing} rounded`}
                />
                <div
                  className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 shrink-0"
                  role="group"
                  aria-label={msg.time.presetsAria}
                >
                  {TIME_PRESETS.map((preset) => {
                    const active = Math.abs(snapshot.timeOfDay - preset.hour) < 0.75;
                    const label = msg.time.preset[preset.id];
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSetTimeOfDay(preset.hour)}
                        aria-pressed={active}
                        title={msg.time.presetTitle(label, formatHour(preset.hour))}
                        className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                          active
                            ? 'bg-[#2a3036] text-[#f7f4ee]'
                            : 'text-[#a3a7ad] hover:text-[#f0ede6]'
                        }`}
                      >
                        <TimePresetIcon id={preset.id} />
                        <span className="hidden sm:inline">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'garage' && (
              <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 flex-1">
                <VehicleSegment compact={viewport.w < 520} />

                {/* Paint Finish Swatches — Bronco or Dadao palette */}
                <div
                  className="flex items-center gap-2 shrink-0"
                  role="group"
                  aria-label={msg.garage.paintAria}
                >
                  <span className="text-xs text-[#a5a8ad] mr-0.5 hidden md:inline">
                    {msg.garage.paintLabel}
                  </span>
                  {paintList.map((paint) => {
                    const active = snapshot.paintId === paint.id;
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
                </div>

                {/* Vehicle-aware open-air / Mobox / Tailgate toggles */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={onToggleRoof}
                    aria-pressed={snapshot.roofOff}
                    title={
                      isDadao
                        ? snapshot.roofOff
                          ? msg.garage.dadaoMobox.titleOn
                          : msg.garage.dadaoMobox.titleOff
                        : snapshot.roofOff
                          ? msg.garage.broncoRoof.titleOn
                          : msg.garage.broncoRoof.titleOff
                    }
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                      snapshot.roofOff
                        ? 'bg-[#2b2319] border-[#e88a3a]/50 text-[#f9d1a0]'
                        : 'bg-transparent border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee]'
                    }`}
                  >
                    <Wind className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {isDadao
                        ? snapshot.roofOff
                          ? msg.garage.dadaoMobox.on
                          : msg.garage.dadaoMobox.off
                        : snapshot.roofOff
                          ? msg.garage.broncoRoof.on
                          : msg.garage.broncoRoof.off}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleDoors}
                    aria-pressed={snapshot.doorsOff}
                    title={
                      isDadao
                        ? snapshot.doorsOff
                          ? msg.garage.dadaoTailgate.titleOn
                          : msg.garage.dadaoTailgate.titleOff
                        : snapshot.doorsOff
                          ? msg.garage.broncoDoors.titleOn
                          : msg.garage.broncoDoors.titleOff
                    }
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                      snapshot.doorsOff
                        ? 'bg-[#2b2319] border-[#e88a3a]/50 text-[#f9d1a0]'
                        : 'bg-transparent border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee]'
                    }`}
                  >
                    <DoorOpen className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {isDadao
                        ? snapshot.doorsOff
                          ? msg.garage.dadaoTailgate.on
                          : msg.garage.dadaoTailgate.off
                        : snapshot.doorsOff
                          ? msg.garage.broncoDoors.on
                          : msg.garage.broncoDoors.off}
                    </span>
                  </button>
                </div>

                {/* Compact Custom Rear License Plate Input */}
                <label className="inline-flex items-center gap-1.5 pl-2 pr-1.5 py-0.5 rounded-lg bg-[#0d0f12] border border-white/10 focus-within:border-[#e88a3a]/70 shrink-0">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8e9399] select-none">
                    {msg.garage.plateLabel}
                  </span>
                  <input
                    type="text"
                    value={snapshot.licensePlate}
                    maxLength={8}
                    placeholder={isDadao ? 'JMC DAO' : 'BRN 066'}
                    aria-label={msg.garage.plateAria}
                    onChange={(e) => onChangeLicensePlate(e.target.value)}
                    className="font-mono-nums w-[74px] bg-transparent text-xs font-semibold uppercase tracking-[0.06em] text-[#f3eee5] placeholder:text-[#5c6168] focus:outline-none"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Row 3: 6 Camera Presets | Always-Ready Quick Toggles */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-2">
            {/* 6-Preset Camera Switcher */}
            <div
              className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 shrink-0 overflow-x-auto max-w-full"
              role="group"
              aria-label={msg.cameras.ariaLabel}
            >
              {CAMERA_PRESETS.map((preset) => {
                const active = snapshot.cameraPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectCamera(preset.id)}
                    aria-pressed={active}
                    className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                      active
                        ? 'bg-[#2a3036] text-[#f7f4ee]'
                        : 'text-[#a3a7ad] hover:text-[#f0ede6]'
                    }`}
                  >
                    {msg.cameras.preset[preset.id]}
                  </button>
                );
              })}
            </div>

            {/* Always-Ready Action Controls */}
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onToggleCruise}
                aria-pressed={snapshot.isCruising}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                  snapshot.isCruising
                    ? 'bg-[#252b31] border-white/16 text-[#f7f4ee]'
                    : 'bg-transparent border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee]'
                }`}
              >
                {snapshot.isCruising ? (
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
                aria-pressed={snapshot.campMode}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                  snapshot.campMode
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
                aria-pressed={snapshot.weatherEnabled}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                  snapshot.weatherEnabled
                    ? isSnowDominant
                      ? 'bg-[#1a2833] border-[#7ec8f2]/45 text-[#b7e0f7]'
                      : activeBiome === 'forest'
                        ? 'bg-[#1a2924] border-[#52a67c]/45 text-[#a9e4c5]'
                        : 'bg-[#2c2218] border-[#df8a3c]/45 text-[#f7cca0]'
                    : 'bg-transparent border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee]'
                }`}
              >
                <CloudSun className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{msg.toggles.weather}</span>
              </button>

              <button
                type="button"
                onClick={onToggleLights}
                aria-pressed={snapshot.lightsOn}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                  snapshot.lightsOn
                    ? 'bg-[#2b261d] border-[#d99c4a]/45 text-[#f7dca8]'
                    : 'bg-transparent border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee]'
                }`}
              >
                <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{msg.toggles.lights}</span>
              </button>

              <button
                type="button"
                onClick={onToggleAudio}
                aria-pressed={snapshot.audioEnabled}
                aria-label={
                  snapshot.audioEnabled
                    ? msg.toggles.muteAudioAria
                    : msg.toggles.enableAudioAria
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                  snapshot.audioEnabled
                    ? 'bg-[#252b31] border-white/16 text-[#f7f4ee]'
                    : 'bg-transparent border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee]'
                }`}
              >
                {snapshot.audioEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span className="hidden md:inline">{msg.toggles.sound}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
