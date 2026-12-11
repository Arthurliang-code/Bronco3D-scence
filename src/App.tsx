import { useCallback, useEffect, useRef, useState } from 'react';
import { ControlDock } from './components/ControlDock';
import { GuideModal } from './components/GuideModal';
import { TouchDriveControls } from './components/TouchDriveControls';
import { BroncoSceneEngine } from './scene/BroncoSceneEngine';
import { detectPadOrTouchDevice, type InputControlMode } from './utils/deviceInput';
import {
  BRONCO_PAINTS,
  TIME_PRESETS,
  type CameraPresetId,
  type PhotoAspect,
  type DriveMode,
  type GoatModeId,
  type SceneSnapshot,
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
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BroncoSceneEngine | null>(null);
  const driveModeRef = useRef<DriveMode>(INITIAL_SNAPSHOT.driveMode);
  const [snapshot, setSnapshot] = useState<SceneSnapshot>(INITIAL_SNAPSHOT);
  const [collapsed, setCollapsed] = useState(false);
  const [photoUiHidden, setPhotoUiHidden] = useState(false);
  // iPad / Android tablets default to the virtual stick rig; desktops default to keyboard
  const [inputControlMode, setInputControlMode] = useState<InputControlMode>(() =>
    detectPadOrTouchDevice() ? 'virtual' : 'keyboard',
  );
  const [guideOpen, setGuideOpen] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    driveModeRef.current = snapshot.driveMode;
  }, [snapshot.driveMode]);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    try {
      const engine = new BroncoSceneEngine(mount, (nextSnap) => {
        setSnapshot(nextSnap);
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
          : 'WebGL is unavailable in this browser context.',
      );
      return undefined;
    }
  }, []);

  const handleTriggerTransfer = useCallback(() => {
    engineRef.current?.triggerTransfer();
  }, []);

  const handleScrubBiome = useCallback((value: number) => {
    engineRef.current?.setBiomeProgress(value);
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

  // Analog channel from the Pad / Tablet virtual stick and pedals
  const handleDriveInput = useCallback((throttle: number, steer: number, drift: boolean) => {
    engineRef.current?.setVirtualDriveInput(throttle, steer, drift);
  }, []);

  const handleSelectGoatMode = useCallback((mode: GoatModeId) => {
    engineRef.current?.setGoatMode(mode);
  }, []);

  const handleToggleCruise = useCallback(() => {
    setSnapshot((prev) => {
      engineRef.current?.setCruising(!prev.isCruising);
      return prev;
    });
  }, []);

  const handleToggleCamp = useCallback(() => {
    setSnapshot((prev) => {
      engineRef.current?.setCampMode(!prev.campMode);
      return prev;
    });
  }, []);

  const handleTriggerHorn = useCallback(() => {
    engineRef.current?.triggerHorn();
  }, []);

  const handleToggleLights = useCallback(() => {
    setSnapshot((prev) => {
      engineRef.current?.setLights(!prev.lightsOn);
      return prev;
    });
  }, []);

  const handleToggleWeather = useCallback(() => {
    setSnapshot((prev) => {
      engineRef.current?.setWeather(!prev.weatherEnabled);
      return prev;
    });
  }, []);

  const handleToggleAudio = useCallback(() => {
    setSnapshot((prev) => {
      engineRef.current?.setAudio(!prev.audioEnabled);
      return prev;
    });
  }, []);

  const handleSetTimeOfDay = useCallback((hour: number) => {
    engineRef.current?.setTimeOfDay(hour);
  }, []);

  const handleCycleTimePreset = useCallback(() => {
    setSnapshot((prev) => {
      // Find next preset strictly ahead in the 24h cycle (with small tolerance)
      const next =
        TIME_PRESETS.find((preset) => preset.hour > prev.timeOfDay + 0.35) ??
        TIME_PRESETS[0];
      engineRef.current?.setTimeOfDay(next.hour);
      return prev;
    });
  }, []);

  const handleToggleRoof = useCallback(() => {
    setSnapshot((prev) => {
      engineRef.current?.setRoofOff(!prev.roofOff);
      return prev;
    });
  }, []);

  const handleToggleDoors = useCallback(() => {
    setSnapshot((prev) => {
      engineRef.current?.setDoorsOff(!prev.doorsOff);
      return prev;
    });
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
    setSnapshot((prev) => {
      const next = !prev.photoMode;
      if (!next) {
        setPhotoUiHidden(false);
      }
      engineRef.current?.setPhotoMode(next);
      return prev;
    });
  }, []);

  const handleTogglePhotoFrozen = useCallback(() => {
    setSnapshot((prev) => {
      engineRef.current?.setPhotoFrozen(!prev.photoFrozen);
      return prev;
    });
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
  // B (Ford truck horn), C (Photo Mode), T (cycle time presets),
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
      } else if ((e.key === 'w' || e.key === 'W') && driveModeRef.current === 'autopilot') {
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
    <main className="relative w-screen h-screen overflow-hidden bg-[#111315]">
      {/* Dedicated isolated WebGL canvas container (never re-mounted by HUD updates) */}
      <div
        ref={canvasMountRef}
        className="fixed inset-0 w-full h-full"
        aria-label="Interactive 3D Ford Bronco Desert to Forest scene"
      />

      {webglError ? (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-6 bg-[#14171a]">
          <div className="max-w-md rounded-xl border border-white/12 bg-[#1c2025] p-6 text-center">
            <h2 className="font-display text-2xl font-bold text-[#f7f4ee] mb-2">
              3D Viewport Unavailable
            </h2>
            <p className="text-sm text-[#c2c6cc] leading-relaxed">{webglError}</p>
          </div>
        </div>
      ) : (
        <>
          <ControlDock
            snapshot={snapshot}
            collapsed={collapsed}
            photoUiHidden={photoUiHidden}
            inputControlMode={inputControlMode}
            onToggleCollapse={() => setCollapsed((c) => !c)}
            onTogglePhotoUiHidden={() => setPhotoUiHidden((h) => !h)}
            onTriggerTransfer={handleTriggerTransfer}
            onScrubBiome={handleScrubBiome}
            onSelectPaint={handleSelectPaint}
            onSelectCamera={handleSelectCamera}
            onSelectDriveMode={handleSelectDriveMode}
            onSelectInputControlMode={setInputControlMode}
            onSelectGoatMode={handleSelectGoatMode}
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
            onOpenGuide={() => setGuideOpen(true)}
          />

          {/* Unmounted outside Stick mode / Photo Mode / Guide so its unmount reset never leaves input held */}
          {inputControlMode === 'virtual' && !snapshot.photoMode && !guideOpen && (
            <TouchDriveControls
              driveMode={snapshot.driveMode}
              dockCollapsed={collapsed}
              onDriveInput={handleDriveInput}
              onSelectDriveMode={handleSelectDriveMode}
              onTriggerHorn={handleTriggerHorn}
            />
          )}
        </>
      )}

      <GuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </main>
  );
}
