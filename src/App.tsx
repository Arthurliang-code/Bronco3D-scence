import { useCallback, useEffect, useRef, useState } from 'react';
import { ControlDock } from './components/ControlDock';
import { BroncoSceneEngine } from './scene/BroncoSceneEngine';
import {
  BRONCO_PAINTS,
  type CameraPresetId,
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

  // Keyboard shortcuts:
  // Space (transfer), H (HUD), P (cruise/park), L (lights), E (weather),
  // W (weather ONLY in autopilot — drives forward in manual!), B (Ford truck horn)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        engineRef.current?.triggerTransfer();
      } else if (e.key === 'h' || e.key === 'H') {
        setCollapsed((c) => !c);
      } else if (e.key === 'p' || e.key === 'P') {
        handleToggleCruise();
      } else if (e.key === 'l' || e.key === 'L') {
        handleToggleLights();
      } else if (e.key === 'e' || e.key === 'E') {
        handleToggleWeather();
      } else if ((e.key === 'w' || e.key === 'W') && driveModeRef.current === 'autopilot') {
        handleToggleWeather();
      } else if ((e.key === 'b' || e.key === 'B') && !e.repeat) {
        handleTriggerHorn();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleToggleCruise, handleToggleLights, handleToggleWeather, handleTriggerHorn]);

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
        <ControlDock
          snapshot={snapshot}
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((c) => !c)}
          onTriggerTransfer={handleTriggerTransfer}
          onScrubBiome={handleScrubBiome}
          onSelectPaint={handleSelectPaint}
          onSelectCamera={handleSelectCamera}
          onSelectDriveMode={handleSelectDriveMode}
          onSelectGoatMode={handleSelectGoatMode}
          onToggleCruise={handleToggleCruise}
          onToggleCamp={handleToggleCamp}
          onTriggerHorn={handleTriggerHorn}
          onToggleLights={handleToggleLights}
          onToggleWeather={handleToggleWeather}
          onToggleAudio={handleToggleAudio}
        />
      )}
    </main>
  );
}
