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
  Keyboard,
  Lightbulb,
  Megaphone,
  Moon,
  Pause,
  Play,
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
  DADAO_PAINTS,
  GOAT_MODES,
  GOAT_MODE_MAP,
  TIME_PRESETS,
  type BiomeTarget,
  type CameraPresetId,
  type DriveMode,
  type GoatModeId,
  type PhotoAspect,
  type SceneSnapshot,
  type TimePresetId,
  type VehicleId,
} from '../types/scene';
import type { InputControlMode } from '../utils/deviceInput';

interface ControlDockProps {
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

const DOCK_TABS: { id: DockTabId; label: string }[] = [
  { id: 'drive', label: 'Drive' },
  { id: 'world', label: 'World' },
  { id: 'garage', label: 'Garage' },
];

const PHOTO_ASPECTS: { id: PhotoAspect; label: string }[] = [
  { id: 'full', label: 'Full' },
  { id: '16:9', label: '16:9' },
  { id: '21:9', label: '21:9' },
];

const BIOME_OPTIONS: { id: BiomeTarget; label: string; short: string }[] = [
  { id: 'desert', label: 'Desert', short: 'Desert' },
  { id: 'forest', label: 'Forest', short: 'Forest' },
  { id: 'snow', label: 'Snow', short: 'Snow' },
];

const IMPACT_LABELS: Record<string, string> = {
  rock: 'ROCK IMPACT',
  tree: 'TREE BRUSH',
  cactus: 'CACTUS HIT',
  mesa: 'MESA HIT',
  brush: 'BRUSH HIT',
};

const IMPACT_WINDOW_MS = 1500;

function formatHour(timeOfDay: number): string {
  const wrapped = ((timeOfDay % 24) + 24) % 24;
  const totalMinutes = Math.round(wrapped * 60) % (24 * 60);
  const hh = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function getTimePhaseLabel(timeOfDay: number): string {
  if (timeOfDay >= 5.2 && timeOfDay < 8.0) return 'Dawn';
  if (timeOfDay >= 8.0 && timeOfDay < 16.8) return 'Day';
  if (timeOfDay >= 16.8 && timeOfDay < 19.6) return 'Sunset';
  return 'Night';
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
  const timePhase = getTimePhaseLabel(snapshot.timeOfDay);
  const activeGoat = GOAT_MODE_MAP[snapshot.goatMode];
  const activeVehicle: VehicleId = snapshot.activeVehicle ?? 'bronco';
  const isDadao = activeVehicle === 'dadao';
  const paintList = isDadao ? DADAO_PAINTS : BRONCO_PAINTS;
  const vehicleSubtitle = isDadao ? '江铃大道 敢探者' : '江铃福特烈马 Bronco';

  const activeBiomeLabel = useMemo(() => {
    const calm = snapshot.weatherEnabled ? timePhase : 'Calm';
    if (snowPct >= 96) return `Alpine Snow · ${calm}`;
    if (forestPct >= 96) return `Evergreen Forest · ${calm}`;
    if (desertPct >= 96) return `Mojave Desert · ${calm}`;
    return `D ${desertPct}% · F ${forestPct}% · S ${snowPct}%`;
  }, [desertPct, forestPct, snowPct, snapshot.weatherEnabled, timePhase]);

  const interactionHint =
    snapshot.driveMode === 'manual'
      ? inputControlMode === 'virtual'
        ? 'Virtual stick to drive'
        : 'WASD / Arrows to drive'
      : snapshot.cameraPreset === 'cockpit'
        ? 'Driver POV'
        : 'Drag to orbit';

  const pitchSign = snapshot.pitchDeg > 0 ? '+' : '';
  const rollSign = snapshot.rollDeg > 0 ? '+' : '';
  const impactFade = impactVisible
    ? Math.max(0, 1 - impactAge / IMPACT_WINDOW_MS)
    : 0;
  const impactLabel = impact ? IMPACT_LABELS[impact.kind] ?? `${impact.kind.toUpperCase()} HIT` : '';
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
      className={`flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/10 shrink-0 ${
        compact ? '' : ''
      }`}
      role="group"
      aria-label="Biome selector"
    >
      {BIOME_OPTIONS.map((biome) => {
        const active = snapshot.targetBiome === biome.id || (!snapshot.isTransferring && activeBiome === biome.id);
        const transferringHere = snapshot.isTransferring && snapshot.targetBiome === biome.id;
        return (
          <button
            key={biome.id}
            type="button"
            onClick={() => onSelectBiome(biome.id)}
            aria-pressed={active || transferringHere}
            title={
              transferringHere
                ? `Transferring to ${biome.label}…`
                : `Transfer to ${biome.label}`
            }
            className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none ${accentRing} ${
              active || transferringHere
                ? biome.id === 'snow'
                  ? 'bg-[#1a2833] text-[#7ec8f2] border border-[#7ec8f2]/45'
                  : biome.id === 'forest'
                    ? 'bg-[#1a2924] text-[#a9e4c5] border border-[#52a67c]/45'
                    : 'bg-[#2b2319] text-[#f9d1a0] border border-[#d94e28]/45'
                : 'text-[#a3a7ad] hover:text-[#f0ede6] border border-transparent'
            }`}
          >
            <BiomeIcon id={biome.id} className="w-3 h-3" />
            <span>{compact ? biome.short : biome.label}</span>
          </button>
        );
      })}
    </div>
  );

  const VehicleSegment = ({ compact = false }: { compact?: boolean }) => (
    <div
      className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/10 shrink-0"
      role="group"
      aria-label="Vehicle switcher"
    >
      {(
        [
          { id: 'bronco' as const, label: 'Bronco', short: 'Bronco' },
          { id: 'dadao' as const, label: '大道 Dadao', short: '大道' },
        ] as const
      ).map((vehicle) => {
        const active = activeVehicle === vehicle.id;
        return (
          <button
            key={vehicle.id}
            type="button"
            onClick={() => onSelectVehicle(vehicle.id)}
            aria-pressed={active}
            className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none ${accentRing} ${
              active
                ? 'bg-[#d94e28] text-[#faf7f2]'
                : 'text-[#a3a7ad] hover:text-[#f0ede6]'
            }`}
          >
            {compact ? vehicle.short : vehicle.label}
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
              <span>Show Photo Bar</span>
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
                    <span>Resume</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Freeze</span>
                  </>
                )}
              </button>

              {/* Camera FOV Slider */}
              <div className="flex items-center gap-2 flex-1 min-w-[140px]">
                <span className="text-[11px] font-medium text-[#a5a8ad] uppercase tracking-wider shrink-0">
                  FOV
                </span>
                <input
                  type="range"
                  min={24}
                  max={72}
                  step={1}
                  value={snapshot.cameraFov}
                  onChange={(e) => onChangeCameraFov(Number(e.target.value))}
                  aria-label="Camera field of view"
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
                aria-label="Photo aspect ratio"
              >
                {PHOTO_ASPECTS.map((item) => {
                  const active = photoAspect === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPhotoAspect(item.id)}
                      aria-pressed={active}
                      className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                        active
                          ? 'bg-[#2a3036] text-[#f7f4ee]'
                          : 'text-[#a3a7ad] hover:text-[#f0ede6]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {/* Hide UI, Capture PNG & Exit */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onTogglePhotoUiHidden}
                  title="Hide photo bar (H)"
                  aria-label="Hide photo bar"
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee] hover:bg-[#22272d] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
                >
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Hide UI</span>
                </button>

                <button
                  type="button"
                  onClick={handleCapture}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-[#faf7f2] bg-[#d94e28] hover:bg-[#e85a32] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a]"
                >
                  {justCaptured ? (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Saved PNG</span>
                    </>
                  ) : (
                    <>
                      <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Capture PNG</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onSetPhotoMode(false)}
                  title="Exit Photo Mode (Esc)"
                  aria-label="Exit Photo Mode"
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
        <header className="flex flex-col gap-0.5 min-w-0 max-w-full sm:max-w-[min(420px,52vw)]">
          <h1 className="font-display text-lg sm:text-[24px] font-bold tracking-[0.04em] text-[#f7f4ee] leading-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.55)]">
            JMC OFFROAD EXPERIENCE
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
          aria-label="Vehicle telemetry"
          className="flex flex-col items-start sm:items-end gap-1.5 shrink-0"
        >
          <div className="rounded-xl bg-[#111418]/[0.94] border border-white/12 px-3.5 py-2 shadow-[0_10px_28px_rgba(0,0,0,0.45)] flex items-center gap-3">
            {/* Speed */}
            <div className="flex items-baseline gap-1">
              <span className="font-mono-nums text-lg font-bold leading-none text-[#f7f4ee]">
                {snapshot.speedKmh}
              </span>
              <span className="text-[10px] font-medium uppercase tracking-wider text-[#9ea4ab]">
                km/h
              </span>
            </div>

            <span className="h-4 w-px bg-white/12" aria-hidden="true" />

            {/* Pitch & Roll */}
            <div className="flex items-center gap-2.5 text-[11px] font-mono-nums text-[#d6d2c8]">
              <span>
                <span className="text-[#8e959c] mr-1">P</span>
                {pitchSign}
                {snapshot.pitchDeg}°
              </span>
              <span>
                <span className="text-[#8e959c] mr-1">R</span>
                {rollSign}
                {snapshot.rollDeg}°
              </span>
            </div>

            <span className="h-4 w-px bg-white/12" aria-hidden="true" />

            {/* Active G.O.A.T. Mode Badge */}
            <span
              className="font-mono-nums text-[11px] font-bold tracking-[0.08em] px-1.5 py-0.5 rounded bg-white/6"
              style={{ color: activeGoat.accentHex }}
            >
              {activeGoat.shortLabel}
            </span>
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
              <span className="text-[#8f969d]">Drive</span>
              <span className="text-white/15" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-nums font-semibold text-[#f7f4ee]">Shift</span>
              <span className="text-[#8f969d]">Drift</span>
              <span className="text-white/15" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-nums font-semibold text-[#f7f4ee]">B</span>
              <span className="text-[#8f969d]">Horn</span>
            </div>
          )}

          {/* Camp Deployed Status Line */}
          {snapshot.campMode && (
            <div className="rounded-lg bg-[#1c1813]/[0.94] border border-[#d99c4a]/35 px-2.5 py-1 text-[11px] font-medium text-[#f5cca0] shadow-[0_6px_18px_rgba(0,0,0,0.38)]">
              {isDadao ? '大道魔盒露营已展开' : 'Overland Camp Deployed'}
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
            aria-label={collapsed ? 'Show controls' : 'Hide controls'}
            className={`pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-t-lg text-xs font-medium text-[#ece8df] bg-[#111418]/[0.94] border border-white/12 hover:bg-[#1e2328] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
              collapsed
                ? '-translate-y-[calc(42px+env(safe-area-inset-bottom,0px))] rounded-lg shadow-lg'
                : 'border-b-0'
            }`}
          >
            {collapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Show Controls</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Hide Controls</span>
              </>
            )}
          </button>
        </div>

        {/* Compact Tabbed Dock Container */}
        <div className="pointer-events-auto rounded-xl bg-[#111418]/[0.94] border border-white/12 px-3 sm:px-4 py-2.5 shadow-[0_14px_38px_rgba(0,0,0,0.52)]">
          {/* Row 1: Vehicle + 3-Biome Selector + Weights Bar + Photo/Guide */}
          <div className="flex flex-col gap-2 pb-2 border-b border-white/10">
            <div className="flex flex-wrap items-center gap-2">
              <VehicleSegment compact={viewport.w < 420} />
              <BiomeSegment compact={viewport.w < 420} />

              <button
                type="button"
                onClick={() => onTriggerTransfer()}
                title="Cycle Desert → Forest → Snow (Space)"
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
                    ? `→ ${snapshot.targetBiome === 'desert' ? 'Desert' : snapshot.targetBiome === 'forest' ? 'Forest' : 'Snow'}`
                    : 'Cycle'}
                </span>
              </button>

              <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                <button
                  type="button"
                  onClick={() => onSetPhotoMode(true)}
                  title="Enter Photo Mode (C)"
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-white/16 bg-[#242a31] hover:bg-[#2f3740] text-[#f7f4ee] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Photo</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenGuide}
                  title="Quick Guide (? or F1)"
                  aria-label="Open Quick Guide"
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-white/12 bg-[#1a1f24] hover:bg-[#262d34] hover:border-[#e88a3a]/45 text-[#d6d2c8] hover:text-[#f7f4ee] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
                >
                  <CircleHelp className="w-3.5 h-3.5 text-[#e88a3a]" aria-hidden="true" />
                  <span className="hidden sm:inline">Guide</span>
                </button>
              </div>
            </div>

            {/* Compact 3-biome weight bar — fits phone portrait without overflow */}
            <div className="flex items-center gap-2 min-w-0" aria-label="Biome transfer weights">
              <div className="flex-1 min-w-0 h-2 rounded-full overflow-hidden flex bg-[#0d0f12] border border-white/10">
                <div
                  className="h-full bg-[#d94e28] transition-[width] duration-200"
                  style={{ width: `${desertPct}%` }}
                  title={`Desert ${desertPct}%`}
                />
                <div
                  className="h-full bg-[#52a67c] transition-[width] duration-200"
                  style={{ width: `${forestPct}%` }}
                  title={`Forest ${forestPct}%`}
                />
                <div
                  className="h-full bg-[#7ec8f2] transition-[width] duration-200"
                  style={{ width: `${snowPct}%` }}
                  title={`Snow ${snowPct}%`}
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
              aria-label="Control categories"
            >
              {DOCK_TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                      active
                        ? 'bg-[#2a3036] text-[#f7f4ee]'
                        : 'text-[#8f959d] hover:text-[#e6e2d8]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Active Tab Panel */}
            {activeTab === 'drive' && (
              <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 flex-1">
                {/* Autopilot / Manual Drive Mode Switch */}
                <div
                  className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 shrink-0"
                  role="group"
                  aria-label="Drive mode"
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
                        {mode === 'autopilot' ? 'Autopilot' : 'Manual'}
                      </button>
                    );
                  })}
                </div>

                {/* Keyboard / Virtual Pad Input Switch (V) */}
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] font-mono-nums uppercase tracking-[0.06em] text-[#9ea4ab] hidden lg:inline">
                    Input
                  </span>
                  <div
                    className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 shrink-0"
                    role="group"
                    aria-label="Driving input"
                  >
                    {(
                      [
                        { id: 'keyboard', label: 'Keys', Icon: Keyboard },
                        { id: 'virtual', label: 'Pad', Icon: Gamepad2 },
                      ] as const
                    ).map((mode) => {
                      const active = inputControlMode === mode.id;
                      return (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => onSelectInputControlMode(mode.id)}
                          aria-pressed={active}
                          title="Toggle Keys / Pad (V)"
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

                {/* G.O.A.T. Modes Segmented Dial */}
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] font-mono-nums uppercase tracking-[0.06em] text-[#9ea4ab] hidden md:inline">
                    G.O.A.T.
                  </span>
                  <div
                    className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 shrink-0"
                    role="group"
                    aria-label="G.O.A.T. terrain mode"
                  >
                    {GOAT_MODES.map((mode) => {
                      const active = snapshot.goatMode === mode.id;
                      return (
                        <button
                          key={mode.id}
                          type="button"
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
                          {mode.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* JMC Dual-Tone Horn */}
                <button
                  type="button"
                  onClick={onTriggerHorn}
                  title="JMC Dual-Tone Horn (B)"
                  aria-label="Sound JMC offroad horn"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee] hover:bg-[#22272c] active:bg-[#2d3339] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing}`}
                >
                  <Megaphone className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Horn</span>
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
                  aria-label="Time of day (24-hour cycle)"
                  className={`time-slider flex-1 min-w-[80px] max-w-[220px] h-5 focus-visible:outline-none focus-visible:ring-2 ${accentRing} rounded`}
                />
                <div
                  className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 shrink-0"
                  role="group"
                  aria-label="Time of day presets"
                >
                  {TIME_PRESETS.map((preset) => {
                    const active = Math.abs(snapshot.timeOfDay - preset.hour) < 0.75;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSetTimeOfDay(preset.hour)}
                        aria-pressed={active}
                        title={`${preset.label} (${formatHour(preset.hour)}) · Press T to cycle`}
                        className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRing} ${
                          active
                            ? 'bg-[#2a3036] text-[#f7f4ee]'
                            : 'text-[#a3a7ad] hover:text-[#f0ede6]'
                        }`}
                      >
                        <TimePresetIcon id={preset.id} />
                        <span className="hidden sm:inline">{preset.label}</span>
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
                  aria-label="Body paint finish"
                >
                  <span className="text-xs text-[#a5a8ad] mr-0.5 hidden md:inline">Paint</span>
                  {paintList.map((paint) => {
                    const active = snapshot.paintId === paint.id;
                    return (
                      <button
                        key={paint.id}
                        type="button"
                        title={paint.name}
                        aria-label={`Select ${paint.name} paint`}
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
                          ? '收起大道魔盒 (Mobox)'
                          : '展开大道魔盒 Mobox'
                        : snapshot.roofOff
                          ? 'Re-attach modular hardtop roof'
                          : 'Remove hardtop roof (Open-Air)'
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
                          ? '大道魔盒 Mobox'
                          : '魔盒 Mobox'
                        : snapshot.roofOff
                          ? 'Roof Off'
                          : 'Roof'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleDoors}
                    aria-pressed={snapshot.doorsOff}
                    title={
                      isDadao
                        ? snapshot.doorsOff
                          ? '收起露营尾门阳台'
                          : '展开露营尾门阳台'
                        : snapshot.doorsOff
                          ? 'Re-attach front doors'
                          : 'Remove front doors (Open-Air)'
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
                          ? '露营尾门阳台'
                          : '尾门阳台'
                        : snapshot.doorsOff
                          ? 'Doors Off'
                          : 'Doors'}
                    </span>
                  </button>
                </div>

                {/* Compact Custom Rear License Plate Input */}
                <label className="inline-flex items-center gap-1.5 pl-2 pr-1.5 py-0.5 rounded-lg bg-[#0d0f12] border border-white/10 focus-within:border-[#e88a3a]/70 shrink-0">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8e9399] select-none">
                    Plate
                  </span>
                  <input
                    type="text"
                    value={snapshot.licensePlate}
                    maxLength={8}
                    placeholder={isDadao ? 'JMC DAO' : 'BRN 066'}
                    aria-label="Custom rear license plate text"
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
              aria-label="Camera angle"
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
                    {preset.label}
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
                    <span>Cruise</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Parked</span>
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
                <span>Camp</span>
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
                <span className="hidden sm:inline">Weather</span>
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
                <span className="hidden sm:inline">Lights</span>
              </button>

              <button
                type="button"
                onClick={onToggleAudio}
                aria-pressed={snapshot.audioEnabled}
                aria-label={snapshot.audioEnabled ? 'Mute ambient sound' : 'Enable ambient sound'}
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
                <span className="hidden md:inline">Sound</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
