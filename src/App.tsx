import { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import { ControlDock } from './components/ControlDock';
import { GuideModal } from './components/GuideModal';
import { TouchDriveControls } from './components/TouchDriveControls';
import { BroncoSceneEngine } from './scene/BroncoSceneEngine';
import { detectPadOrTouchDevice, type InputControlMode } from './utils/deviceInput';
import {
  detectDefaultLocale,
  getMessages,
  persistLocale,
  type Locale,
} from './utils/i18n';
import {
  BRONCO_PAINTS,
  DEFAULT_DADAO_PAINT_ID,
  TIME_PRESETS,
  type BiomeTarget,
  type CameraPresetId,
  type DadaoDamperModeId,
  type DadaoModeId,
  type DadaoPowertrainId,
  type PhotoAspect,
  type DriveMode,
  type GoatModeId,
  type SceneSnapshot,
  type VehicleId,
} from './types/scene';

const INITIAL_SNAPSHOT: SceneSnapshot = {
  biomeProgress: 0,
  isTransferring: false,
  targetBiome: 'desert',
  isCruising: true,
  driveMode: 'autopilot',
  goatMode: 'normal',
  campMode: false,
  lightsOn: true,
  weatherEnabled: true,
  paintId: BRONCO_PAINTS[0].id,
  cameraPreset: 'hero',
  audioEnabled: false,
  timeOfDay: 14.5,
  roofOff: false,
  doorsOff: false,
  licensePlate: 'BRN 066',
  photoMode: false,
  photoFrozen: false,
  cameraFov: 44,
  speedKmh: 23,
  pitchDeg: 0,
  rollDeg: 0,
  activeVehicle: 'bronco',
  dadaoMode: 'eco',
  crawlControl: false,
  tankTurn: false,
  biomeWeights: { desert: 1, forest: 0, snow: 0 },
  lastImpact: null,
  dadaoPowertrain: 'diesel-25t',
  dadaoDamper: 'overland',
  dadaoMobox: false,
  dadaoTailgateOpen: false,
  dadaoSnorkel: true,
  broncoPaintId: BRONCO_PAINTS[0].id,
  dadaoPaintId: DEFAULT_DADAO_PAINT_ID,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BroncoSceneEngine | null>(null);
  const snapshotRef = useRef<SceneSnapshot>(INITIAL_SNAPSHOT);
  const [snapshot, setSnapshot] = useState<SceneSnapshot>(INITIAL_SNAPSHOT);
  const [collapsed, setCollapsed] = useState(false);
  const [photoUiHidden, setPhotoUiHidden] = useState(false);
  // iPad / Android tablets default to the virtual stick rig; desktops default to keyboard
  const [inputControlMode, setInputControlMode] = useState<InputControlMode>(() =>
    detectPadOrTouchDevice() ? 'virtual' : 'keyboard',
  );
  const [guideOpen, setGuideOpen] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [locale, setLocale] = useState<Locale>(() => detectDefaultLocale());
  const msg = getMessages(locale);

  useEffect(() => {
    persistLocale(locale);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
    }
  }, [locale]);

  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    try {
      const engine = new BroncoSceneEngine(mount, (nextSnap) => {
        snapshotRef.current = nextSnap;
        // Yield to the WebGL requestAnimationFrame instead of blocking it on telemetry ticks
        startTransition(() => {
          setSnapshot(nextSnap);
        });
      });
      engineRef.current = engine;
      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      setWebglError(
        err instanceof Error
          ? err.message
          : getMessages(detectDefaultLocale()).app.webglUnavailableFallback,
      );
      return undefined;
    }
  }, []);

  const handleSelectBiome = useCallback((target: BiomeTarget) => {
    engineRef.current?.setBiome(target);
  }, []);

  const handleSelectVehicle = useCallback((id: VehicleId) => {
    engineRef.current?.setVehicle(id);
  }, []);

  const handleSelectPaint = useCallback((paintId: string) => {
    engineRef.current?.setPaint(paintId);
  }, []);

  const handleSelectCamera = useCallback((preset: CameraPresetId) => {
    engineRef.current?.setCameraPreset(preset);
  }, []);

  const handleSelectDriveMode = useCallback((mode: DriveMode) => {
    engineRef.current?.setDriveMode(mode);
  }, []);

  // Analog channel from the Pad / Joystick virtual stick and pedals
  const handleDriveInput = useCallback((throttle: number, steer: number, drift: boolean) => {
    engineRef.current?.setVirtualDriveInput(throttle, steer, drift);
  }, []);

  const handleSelectGoatMode = useCallback((mode: GoatModeId) => {
    engineRef.current?.setGoatMode(mode);
  }, []);

  const handleSelectDadaoMode = useCallback((mode: DadaoModeId) => {
    engineRef.current?.setDadaoMode(mode);
  }, []);

  const handleToggleCrawlControl = useCallback(() => {
    engineRef.current?.setCrawlControl(!snapshotRef.current.crawlControl);
  }, []);

  const handleToggleTankTurn = useCallback(() => {
    engineRef.current?.setTankTurn(!snapshotRef.current.tankTurn);
  }, []);

  const handleSelectDadaoPowertrain = useCallback((pt: DadaoPowertrainId) => {
    engineRef.current?.setDadaoPowertrain(pt);
  }, []);

  const handleSelectDadaoDamper = useCallback((damper: DadaoDamperModeId) => {
    engineRef.current?.setDadaoDamper(damper);
  }, []);

  const handleToggleDadaoMobox = useCallback(() => {
    engineRef.current?.setDadaoMobox(!snapshotRef.current.dadaoMobox);
  }, []);

  const handleToggleDadaoTailgate = useCallback(() => {
    engineRef.current?.setDadaoTailgateOpen(!snapshotRef.current.dadaoTailgateOpen);
  }, []);

  const handleToggleDadaoSnorkel = useCallback(() => {
    engineRef.current?.setDadaoSnorkel(!(snapshotRef.current.dadaoSnorkel ?? true));
  }, []);

  const handleToggleLocale = useCallback(() => {
    setLocale((prev) => (prev === 'zh' ? 'en' : 'zh'));
  }, []);

  const handleToggleCollapse = useCallback(() => {
    setCollapsed((c) => !c);
  }, []);

  const handleTogglePhotoUiHidden = useCallback(() => {
    setPhotoUiHidden((hidden) => !hidden);
  }, []);

  const handleOpenGuide = useCallback(() => {
    setGuideOpen(true);
  }, []);

  const handleCloseGuide = useCallback(() => {
    setGuideOpen(false);
  }, []);

  const handleToggleCruise = useCallback(() => {
    engineRef.current?.setCruising(!snapshotRef.current.isCruising);
  }, []);

  const handleToggleCamp = useCallback(() => {
    engineRef.current?.setCampMode(!snapshotRef.current.campMode);
  }, []);

  const handleTriggerHorn = useCallback(() => {
    engineRef.current?.triggerHorn();
  }, []);

  const handleToggleLights = useCallback(() => {
    engineRef.current?.setLights(!snapshotRef.current.lightsOn);
  }, []);

  const handleToggleWeather = useCallback(() => {
    engineRef.current?.setWeather(!snapshotRef.current.weatherEnabled);
  }, []);

  const handleToggleAudio = useCallback(() => {
    engineRef.current?.setAudio(!snapshotRef.current.audioEnabled);
  }, []);

  const handleSetTimeOfDay = useCallback((hour: number) => {
    engineRef.current?.setTimeOfDay(hour);
  }, []);

  const handleCycleTimePreset = useCallback(() => {
    // Find next preset strictly ahead in the 24h cycle (with small tolerance)
    const next =
      TIME_PRESETS.find((preset) => preset.hour > snapshotRef.current.timeOfDay + 0.35) ??
      TIME_PRESETS[0];
    engineRef.current?.setTimeOfDay(next.hour);
  }, []);

  const handleToggleRoof = useCallback(() => {
    engineRef.current?.setRoofOff(!snapshotRef.current.roofOff);
  }, []);

  const handleToggleDoors = useCallback(() => {
    engineRef.current?.setDoorsOff(!snapshotRef.current.doorsOff);
  }, []);

  const handleChangeLicensePlate = useCallback((text: string) => {
    engineRef.current?.setLicensePlate(text);
  }, []);

  const handleSetPhotoMode = useCallback((active: boolean) => {
    if (!active) {
      setPhotoUiHidden(false);
    }
    engineRef.current?.setPhotoMode(active);
  }, []);

  const handleTogglePhotoMode = useCallback(() => {
    const next = !snapshotRef.current.photoMode;
    if (!next) {
      setPhotoUiHidden(false);
    }
    engineRef.current?.setPhotoMode(next);
  }, []);

  const handleTogglePhotoFrozen = useCallback(() => {
    engineRef.current?.setPhotoFrozen(!snapshotRef.current.photoFrozen);
  }, []);

  const handleChangeCameraFov = useCallback((fov: number) => {
    engineRef.current?.setCameraFov(fov);
  }, []);

  const handleCaptureScreenshot = useCallback((aspect: PhotoAspect) => {
    engineRef.current?.captureScreenshot(aspect);
  }, []);

  // Keyboard shortcuts:
  // Space (transfer), H (toggle HUD/Photo UI), P (cruise/park or photo freeze),
  // L (lights), E (weather), W (weather ONLY in autopilot — drives forward in manual!),
  // B (JMC dual-tone horn), C (Photo Mode), T (cycle time presets),
  // V (Keys / virtual stick driving input),
  // ? / F1 (Quick Guide modal), Esc (close Guide or exit Photo Mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.key === '?' || e.key === 'F1') {
        e.preventDefault();
        setGuideOpen((open) => !open);
        return;
      }
      if (e.key === 'Escape') {
        if (guideOpen) {
          e.preventDefault();
          setGuideOpen(false);
          return;
        }
        if (snapshot.photoMode) {
          handleSetPhotoMode(false);
        }
        return;
      }
      if (guideOpen) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        engineRef.current?.triggerTransfer();
      } else if (e.key === 'h' || e.key === 'H') {
        if (snapshot.photoMode) {
          setPhotoUiHidden((hidden) => !hidden);
        } else {
          setCollapsed((c) => !c);
        }
      } else if (e.key === 'p' || e.key === 'P') {
        if (snapshot.photoMode) {
          handleTogglePhotoFrozen();
        } else {
          handleToggleCruise();
        }
      } else if (e.key === 'l' || e.key === 'L') {
        handleToggleLights();
      } else if (e.key === 'e' || e.key === 'E') {
        handleToggleWeather();
      } else if ((e.key === 'w' || e.key === 'W') && snapshotRef.current.driveMode === 'autopilot') {
        handleToggleWeather();
      } else if ((e.key === 'b' || e.key === 'B') && !e.repeat) {
        handleTriggerHorn();
      } else if (e.key === 'c' || e.key === 'C') {
        handleTogglePhotoMode();
      } else if (e.key === 't' || e.key === 'T') {
        handleCycleTimePreset();
      } else if ((e.key === 'v' || e.key === 'V') && !e.repeat) {
        setInputControlMode((mode) => (mode === 'virtual' ? 'keyboard' : 'virtual'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    guideOpen,
    snapshot.photoMode,
    handleToggleCruise,
    handleTogglePhotoFrozen,
    handleToggleLights,
    handleToggleWeather,
    handleTriggerHorn,
    handleTogglePhotoMode,
    handleCycleTimePreset,
    handleSetPhotoMode,
  ]);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#111418]">
      {/* Dedicated isolated WebGL canvas container (never re-mounted by HUD updates) */}
      <div
        ref={canvasMountRef}
        className="fixed inset-0 w-full h-full"
        aria-label={msg.app.canvasAriaLabel}
      />

      {webglError ? (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-6 bg-[#111418]">
          <div className="max-w-md rounded-xl border border-white/12 bg-[#1c2025] p-6 text-center">
            <h2 className="font-display text-2xl font-bold text-[#f7f4ee] mb-2">
              {msg.app.webglUnavailableTitle}
            </h2>
            <p className="text-sm text-[#c2c6cc] leading-relaxed">{webglError}</p>
          </div>
        </div>
      ) : (
        <>
          <ControlDock
            locale={locale}
            onToggleLocale={handleToggleLocale}
            snapshot={snapshot}
            collapsed={collapsed}
            photoUiHidden={photoUiHidden}
            inputControlMode={inputControlMode}
            onToggleCollapse={handleToggleCollapse}
            onTogglePhotoUiHidden={handleTogglePhotoUiHidden}
            onSelectBiome={handleSelectBiome}
            onSelectVehicle={handleSelectVehicle}
            onSelectPaint={handleSelectPaint}
            onSelectCamera={handleSelectCamera}
            onSelectDriveMode={handleSelectDriveMode}
            onSelectInputControlMode={setInputControlMode}
            onSelectGoatMode={handleSelectGoatMode}
            onSelectDadaoMode={handleSelectDadaoMode}
            onToggleCrawlControl={handleToggleCrawlControl}
            onToggleTankTurn={handleToggleTankTurn}
            onSelectDadaoPowertrain={handleSelectDadaoPowertrain}
            onSelectDadaoDamper={handleSelectDadaoDamper}
            onToggleDadaoMobox={handleToggleDadaoMobox}
            onToggleDadaoTailgate={handleToggleDadaoTailgate}
            onToggleDadaoSnorkel={handleToggleDadaoSnorkel}
            onToggleCruise={handleToggleCruise}
            onToggleCamp={handleToggleCamp}
            onTriggerHorn={handleTriggerHorn}
            onToggleLights={handleToggleLights}
            onToggleWeather={handleToggleWeather}
            onToggleAudio={handleToggleAudio}
            onSetTimeOfDay={handleSetTimeOfDay}
            onToggleRoof={handleToggleRoof}
            onToggleDoors={handleToggleDoors}
            onChangeLicensePlate={handleChangeLicensePlate}
            onSetPhotoMode={handleSetPhotoMode}
            onTogglePhotoFrozen={handleTogglePhotoFrozen}
            onChangeCameraFov={handleChangeCameraFov}
            onCaptureScreenshot={handleCaptureScreenshot}
            onOpenGuide={handleOpenGuide}
          />

          {/* Unmounted outside Pad mode / Photo Mode / Guide so its unmount reset never leaves input held */}
          {inputControlMode === 'virtual' && !snapshot.photoMode && !guideOpen && (
            <TouchDriveControls
              locale={locale}
              driveMode={snapshot.driveMode}
              dockCollapsed={collapsed}
              onDriveInput={handleDriveInput}
              onSelectDriveMode={handleSelectDriveMode}
              onTriggerHorn={handleTriggerHorn}
            />
          )}
        </>
      )}

      <GuideModal
        open={guideOpen}
        locale={locale}
        onToggleLocale={handleToggleLocale}
        onClose={handleCloseGuide}
      />
    </main>
  );
}
