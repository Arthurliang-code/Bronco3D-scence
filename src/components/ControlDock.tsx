import {
  ChevronDown,
  ChevronUp,
  CloudSun,
  Lightbulb,
  Megaphone,
  Pause,
  Play,
  Sun,
  Tent,
  Trees,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  BRONCO_PAINTS,
  CAMERA_PRESETS,
  GOAT_MODES,
  GOAT_MODE_MAP,
  type CameraPresetId,
  type DriveMode,
  type GoatModeId,
  type SceneSnapshot,
} from '../types/scene';

interface ControlDockProps {
  snapshot: SceneSnapshot;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onTriggerTransfer: () => void;
  onScrubBiome: (value: number) => void;
  onSelectPaint: (paintId: string) => void;
  onSelectCamera: (preset: CameraPresetId) => void;
  onSelectDriveMode: (mode: DriveMode) => void;
  onSelectGoatMode: (mode: GoatModeId) => void;
  onToggleCruise: () => void;
  onToggleCamp: () => void;
  onTriggerHorn: () => void;
  onToggleLights: () => void;
  onToggleWeather: () => void;
  onToggleAudio: () => void;
}

export function ControlDock({
  snapshot,
  collapsed,
  onToggleCollapse,
  onTriggerTransfer,
  onScrubBiome,
  onSelectPaint,
  onSelectCamera,
  onSelectDriveMode,
  onSelectGoatMode,
  onToggleCruise,
  onToggleCamp,
  onTriggerHorn,
  onToggleLights,
  onToggleWeather,
  onToggleAudio,
}: ControlDockProps) {
  const forestPct = Math.round(snapshot.biomeProgress * 100);
  const desertPct = 100 - forestPct;
  const headingToForest = snapshot.biomeProgress < 0.5;
  const activeGoat = GOAT_MODE_MAP[snapshot.goatMode];

  const activeBiomeLabel =
    forestPct <= 4
      ? snapshot.weatherEnabled
        ? 'Mojave Desert · Sun Glare & Dust'
        : 'Mojave Desert · Calm'
      : forestPct >= 96
        ? snapshot.weatherEnabled
          ? 'Evergreen Forest · Dappled Light & Mist'
          : 'Evergreen Forest · Calm'
        : `Desert ${desertPct}% · Forest ${forestPct}%`;

  const interactionHint =
    snapshot.driveMode === 'manual'
      ? 'WASD / Arrows to drive'
      : snapshot.cameraPreset === 'cockpit'
        ? 'Driver POV'
        : 'Drag to orbit';

  const pitchSign = snapshot.pitchDeg > 0 ? '+' : '';
  const rollSign = snapshot.rollDeg > 0 ? '+' : '';

  return (
    <>
      {/* Minimal Top-Left Brand Lockup */}
      <header className="pointer-events-none fixed top-5 left-6 z-20 flex flex-col gap-0.5">
        <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-[0.04em] text-[#f7f4ee] leading-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.55)]">
          BRONCO OVERLAND
        </h1>
        <p className="text-xs font-medium text-[#e8e3d9]/85 tracking-[0.02em] drop-shadow-[0_1px_6px_rgba(0,0,0,0.65)]">
          {activeBiomeLabel} <span aria-hidden="true">·</span> {interactionHint}
        </p>
      </header>

      {/* Compact Top-Right Telemetry HUD (Zero backdrop-filter over WebGL) */}
      <aside
        aria-label="Vehicle telemetry"
        className="pointer-events-none fixed top-5 right-6 z-20 flex flex-col items-end gap-1.5"
      >
        <div className="rounded-xl bg-[#14171a]/[0.94] border border-white/12 px-3.5 py-2 shadow-[0_10px_28px_rgba(0,0,0,0.45)] flex items-center gap-3">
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

        {/* Manual Driving Key Hints */}
        {snapshot.driveMode === 'manual' && (
          <div className="rounded-lg bg-[#14171a]/[0.94] border border-white/10 px-2.5 py-1 text-[11px] text-[#c8ccd1] flex items-center gap-2 shadow-[0_6px_18px_rgba(0,0,0,0.38)]">
            <span className="font-mono-nums font-semibold text-[#f7f4ee]">WASD</span>
            <span className="text-[#8f969d]">Drive</span>
            <span className="text-white/15" aria-hidden="true">·</span>
            <span className="font-mono-nums font-semibold text-[#f7f4ee]">Shift</span>
            <span className="text-[#8f969d]">Drift</span>
            <span className="text-white/15" aria-hidden="true">·</span>
            <span className="font-mono-nums font-semibold text-[#f7f4ee]">B</span>
            <span className="text-[#8f969d]">Horn</span>
          </div>
        )}

        {/* Camp Deployed Status Line */}
        {snapshot.campMode && (
          <div className="rounded-lg bg-[#1c1813]/[0.94] border border-[#d99c4a]/35 px-2.5 py-1 text-[11px] font-medium text-[#f5cca0] shadow-[0_6px_18px_rgba(0,0,0,0.38)]">
            Overland Camp Deployed
          </div>
        )}
      </aside>

      {/* Unified Collapsible Bottom Control Dock (Solid/RGBA — Zero backdrop-filter over WebGL) */}
      <div
        className={`fixed bottom-4 left-1/2 z-20 w-[min(980px,95vw)] -translate-x-1/2 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          collapsed ? 'translate-y-[calc(100%+18px)]' : 'translate-y-0'
        }`}
      >
        {/* Attached Collapse / Expand Handle */}
        <div className="flex justify-center mb-1.5">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Show controls' : 'Hide controls'}
            className={`pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-t-lg text-xs font-medium text-[#ece8df] bg-[#14171a]/[0.94] border border-white/12 hover:bg-[#1e2328] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a] ${
              collapsed ? '-translate-y-[42px] rounded-lg shadow-lg' : 'border-b-0'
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

        {/* Compact Multi-Row Dock Container */}
        <div className="pointer-events-auto rounded-xl bg-[#14171a]/[0.94] border border-white/12 px-4 py-2.5 shadow-[0_14px_38px_rgba(0,0,0,0.52)]">
          {/* Row 1: Biome Transfer Action + Interactive Scrub Slider */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 pb-2 border-b border-white/10">
            <button
              type="button"
              onClick={onTriggerTransfer}
              className={`inline-flex items-center justify-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-semibold text-[#faf7f2] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-[#14171a] ${
                headingToForest
                  ? 'bg-[#2c6e4e] hover:bg-[#35825d] focus-visible:ring-[#58b885]'
                  : 'bg-[#c96223] hover:bg-[#dd712e] focus-visible:ring-[#f09652]'
              }`}
            >
              {headingToForest ? (
                <>
                  <Trees className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {snapshot.isTransferring && snapshot.targetBiome === 'forest'
                      ? 'Transferring to Forest…'
                      : 'Transfer to Forest'}
                  </span>
                </>
              ) : (
                <>
                  <Sun className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {snapshot.isTransferring && snapshot.targetBiome === 'desert'
                      ? 'Transferring to Desert…'
                      : 'Transfer to Desert'}
                  </span>
                </>
              )}
            </button>

            <div className="flex items-center gap-3 flex-1 min-w-0">
              <span className="text-xs font-medium text-[#e4a66a] whitespace-nowrap shrink-0">
                Desert
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={0.5}
                value={snapshot.biomeProgress * 100}
                onChange={(e) => onScrubBiome(Number(e.target.value) / 100)}
                aria-label="Desert to Forest biome transfer progress"
                className="biome-slider flex-1 min-w-[100px] h-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a] rounded"
              />
              <span className="text-xs font-medium text-[#7ac79c] whitespace-nowrap shrink-0">
                Forest
              </span>
              <span className="font-mono-nums text-xs text-[#d6d2c8] w-10 text-right shrink-0">
                {forestPct}%
              </span>
            </div>
          </div>

          {/* Row 2: Drive Mode | G.O.A.T. Modes Dial | Paint Swatches */}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2 border-b border-white/8">
            {/* Autopilot / Manual Drive Mode Switch */}
            <div
              className="flex items-center gap-1 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 shrink-0"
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
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a] ${
                      active
                        ? mode === 'manual'
                          ? 'bg-[#c96223] text-[#faf7f2]'
                          : 'bg-[#2a3036] text-[#f7f4ee]'
                        : 'text-[#a3a7ad] hover:text-[#f0ede6]'
                    }`}
                  >
                    {mode === 'autopilot' ? 'Autopilot' : 'Manual'}
                  </button>
                );
              })}
            </div>

            {/* G.O.A.T. Modes Segmented Dial */}
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[11px] font-mono-nums uppercase tracking-[0.06em] text-[#9ea4ab] hidden sm:inline">
                G.O.A.T.
              </span>
              <div
                className="flex items-center gap-1 p-0.5 rounded-lg bg-[#0d0f12] border border-white/8 shrink-0"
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
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a] ${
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

            {/* Paint Finish Swatches */}
            <div
              className="flex items-center gap-2 shrink-0"
              role="group"
              aria-label="Body paint finish"
            >
              <span className="text-xs text-[#a5a8ad] mr-0.5 hidden md:inline">Paint</span>
              {BRONCO_PAINTS.map((paint) => {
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
                        ? 'ring-2 ring-[#f7f4ee] ring-offset-2 ring-offset-[#14171a] scale-105'
                        : 'border border-white/25 hover:scale-105'
                    }`}
                    style={{ backgroundColor: paint.hex }}
                  />
                );
              })}
            </div>
          </div>

          {/* Row 3: 6 Camera Presets | Overland Action Controls (Cruise, Camp, Horn, Weather, Lights, Sound) */}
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
                    className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a] ${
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

            {/* Drive, Camp, Horn, Weather, Lights & Sound Controls */}
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onToggleCruise}
                aria-pressed={snapshot.isCruising}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a] ${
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
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a] ${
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
                onClick={onTriggerHorn}
                title="Ford Dual-Tone Horn (B)"
                aria-label="Sound Bronco horn"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border border-white/10 text-[#b0b4ba] hover:text-[#f7f4ee] hover:bg-[#22272c] active:bg-[#2d3339] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a]"
              >
                <Megaphone className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Horn</span>
              </button>

              <button
                type="button"
                onClick={onToggleWeather}
                aria-pressed={snapshot.weatherEnabled}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a] ${
                  snapshot.weatherEnabled
                    ? headingToForest
                      ? 'bg-[#2c2218] border-[#df8a3c]/45 text-[#f7cca0]'
                      : 'bg-[#1a2924] border-[#52a67c]/45 text-[#a9e4c5]'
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
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a] ${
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
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a] ${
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
