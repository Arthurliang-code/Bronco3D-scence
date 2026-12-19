import { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import {
  ControlDock,
  getDrawerWidth,
  isPortraitMobileViewport,
  type DockTabId,
} from './components/ControlDock';
import {
  type CardActionState,
  type ShareActionState,
} from './components/ConfiguratorPanel';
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
  buildShareConfigUrl,
  createDebouncedUrlSync,
  decodeConfigFromSearchParams,
  replaceUrlWithConfig,
  type DecodedConfigUrl,
} from './utils/configUrl';
import type { ConfigCardPayload } from './utils/configCardRenderer';
import { getDefaultVehicleConfig, type VehicleConfig } from './types/catalog';
import {
  BRONCO_PAINTS,
  DADAO_PAINTS,
  DEFAULT_DADAO_PAINT_ID,
  TIME_PRESETS,
  type BiomeTarget,
  type CameraPresetId,
  type DadaoModeId,
  type PhotoAspect,
  type DriveMode,
  type GoatModeId,
  type SceneSnapshot,
  type VehicleId,
} from './types/scene';

function createInitialSnapshot(cfg: VehicleConfig): SceneSnapshot {
  const isDadao = cfg.vehicle === 'dadao';
  return {
    biomeProgress: 0,
    isTransferring: false,
    targetBiome: 'desert',
    isCruising: true,
    driveMode: 'autopilot',
    goatMode: 'normal',
    campMode: false,
    lightsOn: true,
    weatherEnabled: true,
    paintId: cfg.paintId,
    cameraPreset: 'hero',
    audioEnabled: false,
    timeOfDay: 14.5,
    roofOff: isDadao ? cfg.dadao.mobox : cfg.bronco.roofOff,
    doorsOff: isDadao ? cfg.dadao.tailgateOpen : cfg.bronco.doorsOff,
    licensePlate: cfg.licensePlate,
    photoMode: false,
    photoFrozen: false,
    cameraFov: 44,
    speedKmh: 23,
    pitchDeg: 0,
    rollDeg: 0,
    activeVehicle: cfg.vehicle,
    dadaoMode: 'eco',
    crawlControl: false,
    tankTurn: false,
    biomeWeights: { desert: 1, forest: 0, snow: 0 },
    lastImpact: null,
    dadaoPowertrain: cfg.dadao.powertrain,
    dadaoDamper: cfg.dadao.damper,
    dadaoMobox: cfg.dadao.mobox,
    dadaoTailgateOpen: cfg.dadao.tailgateOpen,
    dadaoSnorkel: cfg.dadao.snorkel,
    broncoPaintId: isDadao ? BRONCO_PAINTS[0].id : cfg.paintId,
    dadaoPaintId: isDadao ? cfg.paintId : DEFAULT_DADAO_PAINT_ID,
    viewMode: 'showcase',
    testDrivePhase: 'idle',
    config: cfg,
  };
}

function formatLocalTimestamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function readViewport(): { w: number; h: number } {
  return {
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  };
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BroncoSceneEngine | null>(null);
  const bootUrlRef = useRef<DecodedConfigUrl | null>(null);
  if (bootUrlRef.current === null) {
    bootUrlRef.current =
      typeof window !== 'undefined' && typeof window.location?.search === 'string'
        ? decodeConfigFromSearchParams(window.location.search)
        : decodeConfigFromSearchParams('');
  }
  const [snapshot, setSnapshot] = useState<SceneSnapshot>(() =>
    createInitialSnapshot(bootUrlRef.current!.config),
  );
  const snapshotRef = useRef<SceneSnapshot>(snapshot);
  const debouncedUrlSyncRef = useRef<ReturnType<typeof createDebouncedUrlSync> | null>(null);
  if (debouncedUrlSyncRef.current === null) {
    debouncedUrlSyncRef.current = createDebouncedUrlSync(180);
  }
  const configJson = JSON.stringify(snapshot.config);
  const hasMountedConfigRef = useRef(false);
  const lastConfigJsonRef = useRef(configJson);
  const [shareState, setShareState] = useState<ShareActionState>('idle');
  const [shareFallbackUrl, setShareFallbackUrl] = useState<string | null>(null);
  const [cardState, setCardState] = useState<CardActionState>('idle');
  const shareTimerRef = useRef<number | null>(null);
  const cardTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const [viewport, setViewport] = useState(readViewport);
  const [panelOpen, setPanelOpen] = useState(() => !isPortraitMobileViewport(readViewport()));
  const [activeTab, setActiveTab] = useState<DockTabId>('configurator');
  const [sheetHeightPx, setSheetHeightPx] = useState(0);
  const [engineReady, setEngineReady] = useState(false);
  const [photoUiHidden, setPhotoUiHidden] = useState(false);
  // iPad / Android tablets default to the virtual stick rig; desktops default to keyboard
  const [inputControlMode, setInputControlMode] = useState<InputControlMode>(() =>
    detectPadOrTouchDevice() ? 'virtual' : 'keyboard',
  );
  const [guideOpen, setGuideOpen] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [locale, setLocale] = useState<Locale>(() => detectDefaultLocale());
  const msg = getMessages(locale);

  const isPortraitMobile = isPortraitMobileViewport(viewport);
  const drawerWidth = getDrawerWidth(viewport);
  const testDriveActive =
    snapshot.testDrivePhase !== 'idle' || snapshot.viewMode === 'test-drive';
  const touchDriveVisible =
    inputControlMode === 'virtual' &&
    !snapshot.photoMode &&
    !guideOpen &&
    !panelOpen &&
    (activeTab === 'drive' || snapshot.driveMode === 'manual' || testDriveActive);

  useEffect(() => {
    const onResize = () => setViewport(readViewport());
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  const prevPortraitRef = useRef(isPortraitMobile);
  useEffect(() => {
    if (prevPortraitRef.current === isPortraitMobile) return;
    prevPortraitRef.current = isPortraitMobile;
    setPanelOpen(!isPortraitMobile);
  }, [isPortraitMobile]);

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
    if (!hasMountedConfigRef.current) {
      hasMountedConfigRef.current = true;
      lastConfigJsonRef.current = configJson;
      const boot = bootUrlRef.current;
      if (boot && boot.hasConfigParams && boot.warnings.length > 0) {
        replaceUrlWithConfig(snapshot.config);
      }
      return;
    }
    if (configJson === lastConfigJsonRef.current) return;
    lastConfigJsonRef.current = configJson;
    debouncedUrlSyncRef.current?.schedule(snapshot.config);
  }, [configJson]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (shareTimerRef.current !== null) {
        window.clearTimeout(shareTimerRef.current);
        shareTimerRef.current = null;
      }
      if (cardTimerRef.current !== null) {
        window.clearTimeout(cardTimerRef.current);
        cardTimerRef.current = null;
      }
      debouncedUrlSyncRef.current?.cancel();
    };
  }, []);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    try {
      const engine = new BroncoSceneEngine(
        mount,
        (nextSnap) => {
          snapshotRef.current = nextSnap;
          // Yield to the WebGL requestAnimationFrame instead of blocking it on telemetry ticks
          startTransition(() => {
            setSnapshot(nextSnap);
          });
        },
        bootUrlRef.current!.config,
      );
      engineRef.current = engine;
      setEngineReady(true);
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

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !engineReady) return;
    if (snapshot.photoMode || touchDriveVisible || !panelOpen) {
      engine.setViewportSafeInset(0, 0);
      return;
    }
    if (isPortraitMobile) {
      engine.setViewportSafeInset(0, sheetHeightPx);
    } else {
      engine.setViewportSafeInset(drawerWidth + 12, 0);
    }
  }, [
    engineReady,
    snapshot.photoMode,
    touchDriveVisible,
    panelOpen,
    isPortraitMobile,
    sheetHeightPx,
    drawerWidth,
  ]);

  const handleSelectBiome = useCallback((target: BiomeTarget) => {
    engineRef.current?.setBiome(target);
  }, []);

  const handleSelectVehicle = useCallback((id: VehicleId) => {
    engineRef.current?.setVehicle(id);
  }, []);

  const handleSelectCamera = useCallback((preset: CameraPresetId) => {
    engineRef.current?.setCameraPreset(preset);
  }, []);

  const handleSelectDriveMode = useCallback(
    (mode: DriveMode) => {
      engineRef.current?.setDriveMode(mode);
      if (mode === 'manual' && inputControlMode === 'virtual') {
        setPanelOpen(false);
      }
    },
    [inputControlMode],
  );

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

  const handleSelectInputControlMode = useCallback((mode: InputControlMode) => {
    setInputControlMode(mode);
    if (mode === 'virtual') {
      setPanelOpen(false);
    }
  }, []);

  const handleSelectTab = useCallback((tab: DockTabId) => {
    setActiveTab(tab);
  }, []);

  const handleToggleLocale = useCallback(() => {
    setLocale((prev) => (prev === 'zh' ? 'en' : 'zh'));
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

  const handleChangeLicensePlate = useCallback((text: string) => {
    engineRef.current?.setLicensePlate(text);
  }, []);

  const handleSetPhotoMode = useCallback((active: boolean) => {
    if (active) {
      setPanelOpen(false);
      engineRef.current?.setViewportSafeInset(0, 0);
    } else {
      setPhotoUiHidden(false);
    }
    engineRef.current?.setPhotoMode(active);
  }, []);

  const handleTogglePhotoMode = useCallback(() => {
    const next = !snapshotRef.current.photoMode;
    if (next) {
      setPanelOpen(false);
      engineRef.current?.setViewportSafeInset(0, 0);
    } else {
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

  const handleStartTestDrive = useCallback(() => {
    setPanelOpen(false);
    engineRef.current?.setViewportSafeInset(0, 0);
    engineRef.current?.startTestDrive();
  }, []);

  const handleCancelTestDrive = useCallback(() => {
    engineRef.current?.cancelTestDrive();
  }, []);

  const handlePatchConfig = useCallback((patch: Partial<VehicleConfig>) => {
    engineRef.current?.applyConfig(patch);
  }, []);

  const handleResetConfig = useCallback(() => {
    engineRef.current?.applyConfig(getDefaultVehicleConfig(snapshotRef.current.activeVehicle));
  }, []);

  const handleShareConfig = useCallback(() => {
    const url = buildShareConfigUrl(snapshotRef.current.config);

    const clearShareTimer = () => {
      if (shareTimerRef.current !== null) {
        window.clearTimeout(shareTimerRef.current);
        shareTimerRef.current = null;
      }
    };

    const markCopied = () => {
      if (!mountedRef.current) return;
      clearShareTimer();
      setShareState('copied');
      setShareFallbackUrl(null);
      shareTimerRef.current = window.setTimeout(() => {
        shareTimerRef.current = null;
        setShareState('idle');
        setShareFallbackUrl(null);
      }, 1600);
    };

    const markFailed = () => {
      if (!mountedRef.current) return;
      clearShareTimer();
      setShareState('failed');
      setShareFallbackUrl(url);
    };

    const legacyCopy = (): boolean => {
      if (typeof document === 'undefined' || !document.body) return false;
      const textarea = document.createElement('textarea');
      textarea.value = url;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '0';
      textarea.style.left = '0';
      textarea.style.opacity = '0';
      textarea.style.fontSize = '16px';
      textarea.style.pointerEvents = 'none';
      document.body.appendChild(textarea);
      let copied = false;
      try {
        textarea.select();
        textarea.setSelectionRange(0, textarea.value.length);
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
      textarea.remove();
      return copied;
    };

    const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
    if (clipboard && typeof clipboard.writeText === 'function') {
      let pending: Promise<void>;
      try {
        pending = clipboard.writeText(url);
      } catch {
        if (legacyCopy()) markCopied();
        else markFailed();
        return;
      }
      pending.then(
        () => markCopied(),
        () => {
          if (legacyCopy()) markCopied();
          else markFailed();
        },
      );
      return;
    }

    if (legacyCopy()) markCopied();
    else markFailed();
  }, []);

  const handleExportConfigCard = useCallback(() => {
    const snap = snapshotRef.current;
    const config = snap.config;
    const isDadao = config.vehicle === 'dadao';
    const paints = isDadao ? DADAO_PAINTS : BRONCO_PAINTS;
    const paint = paints.find((item) => item.id === config.paintId) ?? paints[0];
    const paintName = msg.garage.paintNames[paint.id] ?? paint.name;

    const weights = snap.biomeWeights ?? {
      desert: 1 - snap.biomeProgress,
      forest: snap.biomeProgress,
      snow: 0,
    };
    const snowDominant =
      weights.snow >= 0.4 || (weights.snow >= weights.desert && weights.snow >= weights.forest);
    const accentHex = snowDominant ? '#7ec8f2' : '#e88a3a';

    const card = msg.configurator.card;
    const options = msg.configurator.options;
    const wheelSkuTags = [
      {
        label: card.tireTag,
        value: config.tireSpec === '35-mt' ? options.tire35Mt : options.tire32At,
      },
      {
        label: card.rimTag,
        value: config.rimStyle === 'beadlock' ? options.rimBeadlock : options.rimFactoryAlloy,
      },
    ];
    const skuTags = [
      ...(isDadao
        ? [
            {
              label: card.powertrainTag,
              value:
                config.dadao.powertrain === 'gas-23t'
                  ? options.dadaoGas23t
                  : options.dadaoDiesel25t,
            },
            {
              label: card.damperTag,
              value:
                config.dadao.damper === 'comfort'
                  ? options.dadaoDamperComfort
                  : config.dadao.damper === 'extreme'
                    ? options.dadaoDamperExtreme
                    : options.dadaoDamperOverland,
            },
            {
              label: card.bedTag,
              value: config.dadao.mobox ? options.dadaoMobox : options.dadaoSportRack,
            },
            {
              label: card.tailgateTag,
              value: config.dadao.tailgateOpen
                ? options.dadaoTailgateOpen
                : options.dadaoTailgateClosed,
            },
            {
              label: card.snorkelTag,
              value: config.dadao.snorkel ? options.dadaoSnorkelOn : options.dadaoSnorkelOff,
            },
          ]
        : [
            {
              label: card.roofTag,
              value: config.bronco.roofOff ? options.broncoOpenTop : options.broncoHardtop,
            },
            {
              label: card.doorsTag,
              value: config.bronco.doorsOff ? options.broncoDoorsOff : options.broncoDoorsOn,
            },
            {
              label: card.winchTag,
              value: config.bronco.winch ? options.broncoWinchOn : options.broncoWinchOff,
            },
            {
              label: card.rackTag,
              value: config.bronco.roofGear ? options.broncoRoofGearOn : options.broncoRoofGearOff,
            },
          ]),
      ...wheelSkuTags,
    ];

    const payload: ConfigCardPayload = {
      brandTitle: msg.brand.title,
      vehicleTitle: msg.brand.vehicleSubtitle[config.vehicle],
      paintName,
      paintHex: paint.hex,
      accentHex,
      licensePlate: config.licensePlate,
      plateLabel: msg.garage.plateLabel,
      skuTags,
      shareHint: card.shareHint,
      timestampText: formatLocalTimestamp(new Date()),
    };

    const ok = engineRef.current?.captureConfigCard(payload) ?? false;
    if (!ok) return;
    setCardState('saved');
    if (cardTimerRef.current !== null) {
      window.clearTimeout(cardTimerRef.current);
    }
    cardTimerRef.current = window.setTimeout(() => {
      cardTimerRef.current = null;
      setCardState('idle');
    }, 1400);
  }, [msg]);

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
          setPanelOpen((open) => !open);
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
      } else if (
        (e.key === 'w' || e.key === 'W') &&
        snapshotRef.current.driveMode === 'autopilot' &&
        snapshotRef.current.viewMode !== 'test-drive' &&
        snapshotRef.current.testDrivePhase === 'idle'
      ) {
        handleToggleWeather();
      } else if ((e.key === 'b' || e.key === 'B') && !e.repeat) {
        handleTriggerHorn();
      } else if (e.key === 'c' || e.key === 'C') {
        handleTogglePhotoMode();
      } else if (e.key === 't' || e.key === 'T') {
        handleCycleTimePreset();
      } else if ((e.key === 'v' || e.key === 'V') && !e.repeat) {
        if (inputControlMode === 'keyboard') {
          setInputControlMode('virtual');
          if (!snapshotRef.current.photoMode) {
            setActiveTab('drive');
            setPanelOpen(false);
          }
        } else {
          setInputControlMode('keyboard');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    guideOpen,
    snapshot.photoMode,
    inputControlMode,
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
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            panelOpen={panelOpen}
            onPanelOpenChange={setPanelOpen}
            viewport={viewport}
            touchDriveVisible={touchDriveVisible}
            onSheetHeightChange={setSheetHeightPx}
            photoUiHidden={photoUiHidden}
            inputControlMode={inputControlMode}
            onTogglePhotoUiHidden={handleTogglePhotoUiHidden}
            onSelectBiome={handleSelectBiome}
            onSelectVehicle={handleSelectVehicle}
            onSelectCamera={handleSelectCamera}
            onSelectDriveMode={handleSelectDriveMode}
            onSelectInputControlMode={handleSelectInputControlMode}
            onSelectGoatMode={handleSelectGoatMode}
            onSelectDadaoMode={handleSelectDadaoMode}
            onToggleCrawlControl={handleToggleCrawlControl}
            onToggleTankTurn={handleToggleTankTurn}
            onToggleCruise={handleToggleCruise}
            onToggleCamp={handleToggleCamp}
            onTriggerHorn={handleTriggerHorn}
            onToggleLights={handleToggleLights}
            onToggleWeather={handleToggleWeather}
            onToggleAudio={handleToggleAudio}
            onSetTimeOfDay={handleSetTimeOfDay}
            onChangeLicensePlate={handleChangeLicensePlate}
            onSetPhotoMode={handleSetPhotoMode}
            onTogglePhotoFrozen={handleTogglePhotoFrozen}
            onChangeCameraFov={handleChangeCameraFov}
            onCaptureScreenshot={handleCaptureScreenshot}
            onOpenGuide={handleOpenGuide}
            shareState={shareState}
            shareFallbackUrl={shareFallbackUrl}
            cardState={cardState}
            onPatchConfig={handlePatchConfig}
            onResetConfig={handleResetConfig}
            onShareConfig={handleShareConfig}
            onExportConfigCard={handleExportConfigCard}
            onStartTestDrive={handleStartTestDrive}
            onCancelTestDrive={handleCancelTestDrive}
          />

          {/* Unmounted outside Pad mode / Photo Mode / Guide / open panel / non-drive tabs so its unmount reset never leaves input held */}
          {touchDriveVisible && (
            <TouchDriveControls
              locale={locale}
              driveMode={snapshot.driveMode}
              dockCollapsed
              bottomOffsetPx={0}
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
