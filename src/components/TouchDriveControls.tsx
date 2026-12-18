import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Megaphone } from 'lucide-react';
import type { DriveMode } from '../types/scene';
import { getMessages, type Locale } from '../utils/i18n';

interface TouchDriveControlsProps {
  locale: Locale;
  driveMode: DriveMode;
  /** Retained for backwards compatibility; the rig now anchors to the bottom safe area */
  dockCollapsed: boolean;
  /** Optional extra lift above the bottom safe area, clamped to 0..96px */
  bottomOffsetPx?: number;
  onDriveInput: (throttle: number, steer: number, drift: boolean) => void;
  onSelectDriveMode: (mode: DriveMode) => void;
  onTriggerHorn: () => void;
}

type HeldKey = 'gas' | 'brake' | 'drift';
type Held = Record<HeldKey | 'stick', boolean>;

// Pad is 128px wide and the knob 48px, so a 40px travel keeps the knob fully inside the ring
const MAX_RADIUS = 40;
// Compact landscape pad is 112px wide with the same 48px knob, leaving 32px of travel
const MAX_RADIUS_COMPACT = 32;
const DEADZONE = 0.12;
/** Hard ceiling so extra lift can never push the rig into the upper half or the top HUD */
const MAX_BOTTOM_OFFSET = 96;
/** Short viewports (e.g. 812×375 phone landscape) switch to the compact control sizing */
const COMPACT_VIEWPORT_QUERY = '(max-height: 459px)';

const NO_POINTER = -1;

const IDLE_HELD: Held = { stick: false, gas: false, brake: false, drift: false };

const PAD_BASE =
  'touch-none select-none [-webkit-touch-callout:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a]';

const BUTTON_BASE = `${PAD_BASE} inline-flex flex-col items-center justify-center rounded-2xl border border-white/15 bg-[#1d2227] font-display font-bold tracking-[0.08em] text-[#ece8df] transition-colors cursor-pointer`;

export const TouchDriveControls = memo(function TouchDriveControls({
  locale,
  driveMode,
  bottomOffsetPx = 0,
  onDriveInput,
  onSelectDriveMode,
  onTriggerHorn,
}: TouchDriveControlsProps) {
  const msg = getMessages(locale);
  const padRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const centerRef = useRef({ x: 0, y: 0 });
  const inputRef = useRef({ stickX: 0, stickY: 0, gas: false, brake: false, drift: false });
  const pointerRef = useRef({
    stick: NO_POINTER,
    gas: NO_POINTER,
    brake: NO_POINTER,
    drift: NO_POINTER,
  });
  const driveModeRef = useRef(driveMode);
  const [held, setHeld] = useState<Held>(IDLE_HELD);
  const [isCompactLandscape, setIsCompactLandscape] = useState(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia(COMPACT_VIEWPORT_QUERY).matches
  );

  const safeBottomOffset = Math.min(
    Math.max(0, Number.isFinite(bottomOffsetPx) ? bottomOffsetPx : 0),
    MAX_BOTTOM_OFFSET
  );

  useEffect(() => {
    driveModeRef.current = driveMode;
  }, [driveMode]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(COMPACT_VIEWPORT_QUERY);
    const sync = () => setIsCompactLandscape(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  const commit = useCallback(() => {
    const input = inputRef.current;
    // Pedals give full throttle; otherwise the stick's vertical axis drives analog throttle
    const pedal = (input.gas ? 1 : 0) - (input.brake ? 1 : 0);
    // Stick right / down are +X / +Y, but the engine steers left with +1 and accelerates with +1
    onDriveInput(pedal !== 0 ? pedal : -input.stickY, -input.stickX, input.drift);
  }, [onDriveInput]);

  const resetAll = useCallback(() => {
    inputRef.current = { stickX: 0, stickY: 0, gas: false, brake: false, drift: false };
    pointerRef.current = { stick: NO_POINTER, gas: NO_POINTER, brake: NO_POINTER, drift: NO_POINTER };
    if (knobRef.current) knobRef.current.style.transform = 'translate3d(0, 0, 0)';
    setHeld(IDLE_HELD);
    onDriveInput(0, 0, false);
  }, [onDriveInput]);

  // Never leave virtual input stuck: reset on window blur / tab hide and on unmount
  // (Photo Mode, Quick Guide, or switching back to keyboard)
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) resetAll();
    };
    window.addEventListener('blur', resetAll);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('blur', resetAll);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      onDriveInput(0, 0, false);
    };
  }, [resetAll, onDriveInput]);

  // The engine zeroes virtual input on Autopilot / Camp transitions — re-assert what is still held
  useEffect(() => {
    commit();
  }, [driveMode, commit]);

  const engageManual = () => {
    // Grabbing the stick or a pedal hands over control immediately, even from Autopilot / Parked / Camp
    if (driveModeRef.current !== 'manual') onSelectDriveMode('manual');
  };

  const applyStick = (clientX: number, clientY: number) => {
    const maxRadius = isCompactLandscape ? MAX_RADIUS_COMPACT : MAX_RADIUS;
    const dx = clientX - centerRef.current.x;
    const dy = clientY - centerRef.current.y;
    const dist = Math.hypot(dx, dy) || 1;
    const travel = Math.min(dist, maxRadius);
    const px = (dx / dist) * travel;
    const py = (dy / dist) * travel;

    let sx = px / maxRadius;
    let sy = py / maxRadius;
    const mag = Math.hypot(sx, sy);
    if (mag < DEADZONE) {
      sx = 0;
      sy = 0;
    } else {
      // Rescale above the deadzone so a full tilt still reaches ±1
      const gain = Math.min(1, (mag - DEADZONE) / (1 - DEADZONE)) / mag;
      sx *= gain;
      sy *= gain;
    }

    inputRef.current.stickX = sx;
    inputRef.current.stickY = sy;
    if (knobRef.current) knobRef.current.style.transform = `translate3d(${px}px, ${py}px, 0)`;
    commit();
  };

  const capturePointer = (target: HTMLElement, pointerId: number) => {
    try {
      target.setPointerCapture(pointerId);
    } catch {
      // Ignore DOMException from synthetic events or already-released pointers
    }
  };

  const handleStickDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerRef.current.stick !== NO_POINTER) return;
    e.preventDefault();
    e.stopPropagation();
    pointerRef.current.stick = e.pointerId;
    capturePointer(e.currentTarget, e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    centerRef.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    // No easing while dragging — the knob must track the thumb 1:1
    if (knobRef.current) knobRef.current.style.transition = 'none';
    engageManual();
    setHeld((prev) => ({ ...prev, stick: true }));
    applyStick(e.clientX, e.clientY);
  };

  const handleStickMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== pointerRef.current.stick) return;
    e.stopPropagation();
    applyStick(e.clientX, e.clientY);
  };

  const handleStickEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== pointerRef.current.stick) return;
    e.stopPropagation();
    pointerRef.current.stick = NO_POINTER;
    inputRef.current.stickX = 0;
    inputRef.current.stickY = 0;
    const knob = knobRef.current;
    if (knob) {
      // Re-enable the CSS transition before the knob eases back to center
      knob.style.transition = '';
      void knob.offsetWidth;
      knob.style.transform = 'translate3d(0, 0, 0)';
    }
    setHeld((prev) => ({ ...prev, stick: false }));
    commit();
  };

  const pressPedal =
    (key: HeldKey) =>
    (e: ReactPointerEvent<HTMLButtonElement>): void => {
      if (pointerRef.current[key] !== NO_POINTER) return;
      e.preventDefault();
      e.stopPropagation();
      pointerRef.current[key] = e.pointerId;
      capturePointer(e.currentTarget, e.pointerId);
      inputRef.current[key] = true;
      if (key !== 'drift') engageManual();
      setHeld((prev) => ({ ...prev, [key]: true }));
      commit();
    };

  const releasePedal =
    (key: HeldKey) =>
    (e: ReactPointerEvent<HTMLButtonElement>): void => {
      if (e.pointerId !== pointerRef.current[key]) return;
      e.stopPropagation();
      pointerRef.current[key] = NO_POINTER;
      inputRef.current[key] = false;
      setHeld((prev) => ({ ...prev, [key]: false }));
      commit();
    };

  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-20 flex items-end justify-between gap-4 pl-[calc(1rem+env(safe-area-inset-left,0px))] pr-[calc(1rem+env(safe-area-inset-right,0px))] transition-[bottom] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] sm:pl-[calc(2rem+env(safe-area-inset-left,0px))] sm:pr-[calc(2rem+env(safe-area-inset-right,0px))]"
      style={{
        bottom: `calc(1rem + env(safe-area-inset-bottom, 0px) + ${safeBottomOffset}px)`,
      }}
    >
      {/* Left analog virtual joystick — steer (X) + optional analog throttle (Y) */}
      <div className="pointer-events-auto flex flex-col items-center gap-2">
        {!isCompactLandscape && driveMode !== 'manual' && (
          <span className="rounded-md border border-white/12 bg-[#14171a]/[0.88] px-2 py-1 text-[11px] font-medium text-[#c8ccd1] whitespace-nowrap">
            {msg.touch.touchStickHint}
          </span>
        )}
        <div
          ref={padRef}
          onPointerDown={handleStickDown}
          onPointerMove={handleStickMove}
          onPointerUp={handleStickEnd}
          onPointerCancel={handleStickEnd}
          onLostPointerCapture={handleStickEnd}
          aria-label={msg.touch.stickAria}
          className={`${PAD_BASE} relative ${isCompactLandscape ? 'h-28 w-28' : 'h-32 w-32'} rounded-full border bg-[#14171a]/[0.88] cursor-grab active:cursor-grabbing ${
            held.stick ? 'border-[#e88a3a]/70' : 'border-white/15'
          }`}
        >
          <span
            aria-hidden="true"
            className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-white/10 ${
              isCompactLandscape ? 'h-11 w-px' : 'h-14 w-px'
            }`}
          />
          <span
            aria-hidden="true"
            className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-white/10 ${
              isCompactLandscape ? 'h-px w-11' : 'h-px w-14'
            }`}
          />
          <div
            ref={knobRef}
            className={`absolute left-1/2 top-1/2 -ml-6 -mt-6 flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#e88a3a] bg-[#1d2227] transition-transform duration-200 ease-out ${
              held.stick
                ? 'shadow-[0_0_18px_rgba(232,138,58,0.6),0_0_0_5px_rgba(232,138,58,0.18)]'
                : 'shadow-[0_0_12px_rgba(232,138,58,0.3)]'
            }`}
          >
            <span className="h-3.5 w-3.5 rounded-full bg-[#e88a3a] shadow-[0_0_8px_rgba(232,138,58,0.7)]" />
          </div>
        </div>
      </div>

      {/* Right tactile off-road buttons — hold GAS while steering and holding DRIFT */}
      <div
        className={`pointer-events-auto grid grid-cols-2 ${
          isCompactLandscape ? 'gap-2' : 'gap-2.5'
        }`}
      >
        <button
          type="button"
          aria-label={msg.touch.driftAria}
          onPointerDown={pressPedal('drift')}
          onPointerUp={releasePedal('drift')}
          onPointerCancel={releasePedal('drift')}
          onLostPointerCapture={releasePedal('drift')}
          className={`${BUTTON_BASE} ${
            isCompactLandscape ? 'h-10 text-xs' : 'h-12 text-sm'
          } leading-tight ${
            held.drift
              ? 'border-[#e88a3a] bg-[#8a5a1e] text-[#ffe3bd] shadow-[0_0_22px_rgba(232,138,58,0.55)]'
              : 'hover:bg-[#272d34]'
          }`}
        >
          <span>{msg.touch.driftLabel}</span>
          {msg.touch.driftSub && (
            <span className="text-[9px] tracking-[0.1em] opacity-70 leading-none mt-0.5">
              {msg.touch.driftSub}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onTriggerHorn}
          aria-label={msg.touch.hornAria}
          title={msg.touch.hornTitle}
          className={`${BUTTON_BASE} ${
            isCompactLandscape ? 'h-10 text-xs' : 'h-12 text-sm'
          } leading-tight hover:bg-[#272d34] active:bg-[#2d3339]`}
        >
          <span className="inline-flex items-center gap-1">
            <Megaphone className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{msg.touch.hornLabel}</span>
          </span>
          {msg.touch.hornSub && (
            <span className="text-[9px] tracking-[0.1em] opacity-70 leading-none mt-0.5">
              {msg.touch.hornSub}
            </span>
          )}
        </button>

        <button
          type="button"
          aria-label={msg.touch.brakeAria}
          onPointerDown={pressPedal('brake')}
          onPointerUp={releasePedal('brake')}
          onPointerCancel={releasePedal('brake')}
          onLostPointerCapture={releasePedal('brake')}
          className={`${BUTTON_BASE} ${
            isCompactLandscape
              ? 'h-14 w-14 text-sm'
              : 'h-[68px] w-[68px] text-base sm:h-20 sm:w-20'
          } leading-tight ${
            held.brake
              ? 'border-[#e0646c] bg-[#a3272f] text-[#faf7f2] shadow-[0_0_22px_rgba(190,40,48,0.55)]'
              : 'hover:bg-[#272d34]'
          }`}
        >
          <span>{msg.touch.brakeLabel}</span>
          {msg.touch.brakeSub && (
            <span className="text-[10px] tracking-[0.1em] opacity-75 leading-none mt-0.5">
              {msg.touch.brakeSub}
            </span>
          )}
        </button>

        <button
          type="button"
          aria-label={msg.touch.gasAria}
          onPointerDown={pressPedal('gas')}
          onPointerUp={releasePedal('gas')}
          onPointerCancel={releasePedal('gas')}
          onLostPointerCapture={releasePedal('gas')}
          className={`${BUTTON_BASE} ${
            isCompactLandscape
              ? 'h-14 w-14 text-sm'
              : 'h-[68px] w-[68px] text-base sm:h-20 sm:w-20'
          } leading-tight ${
            held.gas
              ? 'border-[#f09652] bg-[#c96223] text-[#faf7f2] shadow-[0_0_22px_rgba(201,98,35,0.55)]'
              : 'hover:bg-[#272d34]'
          }`}
        >
          <span>{msg.touch.gasLabel}</span>
          {msg.touch.gasSub && (
            <span className="text-[10px] tracking-[0.1em] opacity-75 leading-none mt-0.5">
              {msg.touch.gasSub}
            </span>
          )}
        </button>
      </div>
    </div>
  );
});
