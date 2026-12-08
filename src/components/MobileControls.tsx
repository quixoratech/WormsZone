import React, { useCallback, useEffect, useRef } from 'react';
import { soundEngine } from '../game/audio';
import type { ControlPreset } from '../game/types';

function isHudInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('button, input, select, a, [data-hud-interactive]'));
}

export interface MobileControlsProps {
  controlPreset: ControlPreset;
  leftHanded: boolean;
  isRotated: boolean;
  /** Configurable circular radius (in CSS px) for inner thumbstick travel. */
  maxRadius?: number;
  /** Normalized deadzone threshold (0..1). */
  deadzone?: number;
  /** Input polling response curve multiplier (0.4 = precise, 1.0 = linear, 2.0 = quick-turn). */
  sensitivity?: number;
  /** Receives normalized X/Y joystick input in [-1, 1] and active state. */
  onJoystickVector: (nx: number, ny: number, active: boolean) => void;
  /** Receives press-and-hold boost state independently via multitouch. */
  onBoostChange: (active: boolean) => void;
}

const DEFAULT_MAX_RADIUS = 44;
const DEFAULT_DEADZONE = 0.06;
const BASE_DIAMETER = 112;
const BASE_HALF = BASE_DIAMETER / 2;
/** Distance multiplier beyond which the floating base smoothly follows the thumb for instant 180° turns. */
const LEASH_RATIO = 1.15;

const SUPPORTS_POINTER =
  typeof window !== 'undefined' && typeof window.PointerEvent !== 'undefined';

/**
 * Silky-smooth Worms Zone.io mobile control layer:
 * - Soft-follow floating analog joystick (instant 180° reversal with tiny thumb flick)
 * - Cached fixed joystick center (zero getBoundingClientRect reflows per move frame)
 * - Window-level active pointer tracking (immune to Android WebView lostpointercapture drops)
 * - Adaptive low-pass filter to eliminate noisy Android digitizer stepping without input lag
 * - Authentic thin orange Worms Zone steering ring + double-chevron orange boost ring
 * - Independent multitouch BOOST button inside safe areas
 */
export function MobileControls({
  controlPreset,
  leftHanded,
  isRotated,
  maxRadius = DEFAULT_MAX_RADIUS,
  deadzone = DEFAULT_DEADZONE,
  sensitivity = 1.0,
  onJoystickVector,
  onBoostChange,
}: MobileControlsProps) {
  const joyZoneRef = useRef<HTMLDivElement | null>(null);
  const floatBaseRef = useRef<HTMLDivElement | null>(null);
  const floatKnobRef = useRef<HTMLDivElement | null>(null);
  const floatArrowRef = useRef<HTMLDivElement | null>(null);

  const fixedZoneRef = useRef<HTMLDivElement | null>(null);
  const fixedRingRef = useRef<HTMLDivElement | null>(null);
  const fixedKnobRef = useRef<HTMLDivElement | null>(null);
  const fixedArrowRef = useRef<HTMLDivElement | null>(null);

  const boostBtnRef = useRef<HTMLButtonElement | null>(null);
  const tapBoostZoneRef = useRef<HTMLDivElement | null>(null);

  // Active pointer / touch IDs (independent for rock-solid multitouch)
  const joyIdRef = useRef<number | null>(null);
  const boostIdRef = useRef<number | null>(null);
  const lastJoyEventMsRef = useRef<number>(0);
  const lastBoostEventMsRef = useRef<number>(0);
  const originStageRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const fixedCenterClientRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastAngleRef = useRef<number>(0);
  const smoothVecRef = useRef<{ x: number; y: number; init: boolean }>({ x: 0, y: 0, init: false });

  // Keep latest callbacks/props in refs so listeners never churn or duplicate
  const propsRef = useRef({
    isRotated,
    maxRadius,
    deadzone,
    sensitivity,
    onJoystickVector,
    onBoostChange,
  });
  propsRef.current = {
    isRotated,
    maxRadius,
    deadzone,
    sensitivity,
    onJoystickVector,
    onBoostChange,
  };

  const clientToStage = useCallback((clientX: number, clientY: number) => {
    if (propsRef.current.isRotated) {
      return { x: clientY, y: window.innerWidth - clientX };
    }
    return { x: clientX, y: clientY };
  }, []);

  const clientDeltaToStage = useCallback((pdx: number, pdy: number) => {
    if (propsRef.current.isRotated) {
      return { dx: pdy, dy: -pdx };
    }
    return { dx: pdx, dy: pdy };
  }, []);

  const positionFloatBase = useCallback((stageX: number, stageY: number) => {
    const base = floatBaseRef.current;
    if (!base) return;
    base.style.transform = `translate3d(${stageX - BASE_HALF}px, ${stageY - BASE_HALF}px, 0)`;
  }, []);

  const setFloatVisible = useCallback((visible: boolean, stageX = 0, stageY = 0) => {
    const base = floatBaseRef.current;
    if (!base) return;
    if (visible) {
      base.style.visibility = 'visible';
      base.style.opacity = '1';
      base.style.transform = `translate3d(${stageX - BASE_HALF}px, ${stageY - BASE_HALF}px, 0)`;
    } else {
      base.style.opacity = '0';
      base.style.visibility = 'hidden';
      const knob = floatKnobRef.current;
      if (knob) knob.style.transform = 'translate3d(0px, 0px, 0)';
      const arrow = floatArrowRef.current;
      if (arrow) arrow.style.opacity = '0';
    }
  }, []);

  const setFixedVisual = useCallback(
    (active: boolean, kx = 0, ky = 0, angle = 0, showArrow = false) => {
      const ring = fixedRingRef.current;
      const knob = fixedKnobRef.current;
      const arrow = fixedArrowRef.current;
      if (ring) {
        if (active) ring.classList.add('wz-joy-active');
        else ring.classList.remove('wz-joy-active');
      }
      if (knob) {
        knob.style.transform = `translate3d(${kx}px, ${ky}px, 0) scale(${active ? 1.06 : 1})`;
      }
      if (arrow) {
        arrow.style.opacity = showArrow ? '1' : '0';
        arrow.style.transform = `rotate(${angle}rad)`;
      }
    },
    []
  );

  const setBoostVisual = useCallback((active: boolean) => {
    const btn = boostBtnRef.current;
    if (!btn) return;
    if (active) btn.classList.add('wz-boost-active');
    else btn.classList.remove('wz-boost-active');
  }, []);

  const applyDisplacement = useCallback(
    (
      dx: number,
      dy: number,
      knobEl: HTMLDivElement | null,
      arrowEl: HTMLDivElement | null,
      isFixed: boolean
    ) => {
      const {
        maxRadius: maxR,
        deadzone: dz,
        sensitivity: rawSens,
        onJoystickVector: emit,
      } = propsRef.current;
      const sens = Math.max(0.4, Math.min(2.0, rawSens || 1.0));
      const effectiveDz = Math.max(0.025, Math.min(0.14, dz / Math.pow(sens, 0.45)));
      const dist = Math.hypot(dx, dy);
      const clamped = dist > maxR ? maxR : dist;
      const rawAngle = dist > 0.001 ? Math.atan2(dy, dx) : lastAngleRef.current;
      const kx = dist > 0.4 ? Math.cos(rawAngle) * clamped : 0;
      const ky = dist > 0.4 ? Math.sin(rawAngle) * clamped : 0;

      const mag = clamped / maxR;
      const pastDeadzone = mag > effectiveDz;

      if (pastDeadzone) {
        const t = Math.min(1, Math.max(0, (mag - effectiveDz) / (1 - effectiveDz)));
        const curvedMag = Math.max(0.08, Math.pow(t, 1 / sens));
        const targetX = Math.cos(rawAngle) * curvedMag;
        const targetY = Math.sin(rawAngle) * curvedMag;

        // Adaptive low-pass filter: suppresses micro-jitter on slow curves, instant on fast flicks
        const sv = smoothVecRef.current;
        if (!sv.init) {
          sv.x = targetX;
          sv.y = targetY;
          sv.init = true;
        } else {
          const delta = Math.hypot(targetX - sv.x, targetY - sv.y);
          const alpha = delta > 0.35 ? 0.84 : delta > 0.12 ? 0.65 : 0.48;
          sv.x += (targetX - sv.x) * alpha;
          sv.y += (targetY - sv.y) * alpha;
        }
        const smoothAngle = Math.atan2(sv.y, sv.x);
        lastAngleRef.current = smoothAngle;
        emit(sv.x, sv.y, true);
      } else {
        // Hold last steady heading inside deadzone without snapping or jitter
        emit(0, 0, true);
      }

      if (isFixed) {
        setFixedVisual(true, kx, ky, rawAngle, pastDeadzone);
      } else {
        if (knobEl) {
          knobEl.style.transform = `translate3d(${kx}px, ${ky}px, 0) scale(1.06)`;
        }
        if (arrowEl) {
          arrowEl.style.opacity = pastDeadzone ? '1' : '0';
          arrowEl.style.transform = `rotate(${rawAngle}rad)`;
        }
      }
    },
    [setFixedVisual]
  );

  const releaseAll = useCallback(() => {
    if (joyIdRef.current !== null) {
      joyIdRef.current = null;
      smoothVecRef.current.init = false;
      setFloatVisible(false);
      setFixedVisual(false, 0, 0, 0, false);
      propsRef.current.onJoystickVector(0, 0, false);
    }
    if (boostIdRef.current !== null) {
      boostIdRef.current = null;
      setBoostVisual(false);
      propsRef.current.onBoostChange(false);
    }
  }, [setBoostVisual, setFixedVisual, setFloatVisible]);

  // Global safety cleanup on blur, visibility change, or when Android WebView drops a pointercancel
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) releaseAll();
    };
    // Failsafe: if ALL physical fingers have lifted off the touchscreen, force-clear any stuck pointer IDs
    const onTouchZeroCheck = (e: TouchEvent) => {
      if (e.touches.length === 0) {
        releaseAll();
      }
    };
    window.addEventListener('blur', releaseAll);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('touchend', onTouchZeroCheck, { passive: true });
    window.addEventListener('touchcancel', onTouchZeroCheck, { passive: true });
    return () => {
      window.removeEventListener('blur', releaseAll);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('touchend', onTouchZeroCheck);
      window.removeEventListener('touchcancel', onTouchZeroCheck);
      releaseAll();
    };
  }, [releaseAll]);

  // Reset active drags if preset, handedness, or rotation flips mid-game
  useEffect(() => {
    releaseAll();
  }, [controlPreset, leftHanded, isRotated, releaseAll]);

  const usesFloating = controlPreset === 'floating' || controlPreset === 'tap';

  // --- FLOATING / TWIN-PAD SOFT-FOLLOW JOYSTICK LISTENERS ---
  useEffect(() => {
    if (!usesFloating) return;
    const zone = joyZoneRef.current;
    if (!zone) return;

    const startAt = (id: number, clientX: number, clientY: number) => {
      const now = performance.now();
      if (id === boostIdRef.current) return false;
      // Recover automatically if Android WebView silently swallowed a previous pointerup/pointercancel
      if (joyIdRef.current !== null && now - lastJoyEventMsRef.current < 1600) return false;
      soundEngine.unlock();
      joyIdRef.current = id;
      lastJoyEventMsRef.current = now;
      smoothVecRef.current.init = false;
      const pt = clientToStage(clientX, clientY);
      originStageRef.current = pt;
      setFloatVisible(true, pt.x, pt.y);
      if (floatKnobRef.current) {
        floatKnobRef.current.style.transform = 'translate3d(0px, 0px, 0) scale(1.06)';
      }
      if (floatArrowRef.current) {
        floatArrowRef.current.style.opacity = '0';
      }
      propsRef.current.onJoystickVector(0, 0, true);
      return true;
    };

    const moveAt = (id: number, clientX: number, clientY: number) => {
      if (id !== joyIdRef.current) return;
      lastJoyEventMsRef.current = performance.now();
      const pt = clientToStage(clientX, clientY);
      let dx = pt.x - originStageRef.current.x;
      let dy = pt.y - originStageRef.current.y;

      // Soft-follow leash: base smoothly slides behind thumb past rim for instant 180° turns
      const leash = propsRef.current.maxRadius * LEASH_RATIO;
      const dist = Math.hypot(dx, dy);
      if (dist > leash && dist > 0.001) {
        const pull = dist - leash;
        const ux = dx / dist;
        const uy = dy / dist;
        originStageRef.current.x += ux * pull;
        originStageRef.current.y += uy * pull;
        positionFloatBase(originStageRef.current.x, originStageRef.current.y);
        dx = ux * leash;
        dy = uy * leash;
      }

      applyDisplacement(dx, dy, floatKnobRef.current, floatArrowRef.current, false);
    };

    const endAt = (id: number) => {
      if (id !== joyIdRef.current) return;
      joyIdRef.current = null;
      smoothVecRef.current.init = false;
      setFloatVisible(false);
      propsRef.current.onJoystickVector(0, 0, false);
    };

    if (SUPPORTS_POINTER) {
      const onDown = (e: PointerEvent) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (isHudInteractiveTarget(e.target)) return;
        e.stopPropagation();
        if (e.cancelable) e.preventDefault();
        startAt(e.pointerId, e.clientX, e.clientY);
      };
      const onMove = (e: PointerEvent) => {
        if (e.pointerId !== joyIdRef.current) return;
        if (e.cancelable) e.preventDefault();
        moveAt(e.pointerId, e.clientX, e.clientY);
      };
      const onUp = (e: PointerEvent) => {
        if (e.pointerId !== joyIdRef.current) return;
        endAt(e.pointerId);
      };

      zone.addEventListener('pointerdown', onDown, { passive: false });
      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp, { passive: true });
      window.addEventListener('pointercancel', onUp, { passive: true });

      return () => {
        zone.removeEventListener('pointerdown', onDown);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };
    }

    const onTouchStart = (e: TouchEvent) => {
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      const t = e.changedTouches[0];
      if (t) startAt(t.identifier, t.clientX, t.clientY);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (joyIdRef.current === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === joyIdRef.current) {
          if (e.cancelable) e.preventDefault();
          moveAt(t.identifier, t.clientX, t.clientY);
          break;
        }
      }
    };
    const onTouchEnd = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === joyIdRef.current) {
          endAt(t.identifier);
          break;
        }
      }
    };

    zone.addEventListener('touchstart', onTouchStart, { passive: false });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      zone.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [usesFloating, applyDisplacement, clientToStage, positionFloatBase, setFloatVisible]);

  // --- FIXED JOYSTICK LISTENERS (Cached center, window-level tracking, zero reflow on move) ---
  useEffect(() => {
    if (controlPreset !== 'joystick') return;
    const zone = fixedZoneRef.current;
    if (!zone) return;

    const cacheRingCenter = () => {
      const ring = fixedRingRef.current;
      if (!ring) return;
      const rect = ring.getBoundingClientRect();
      fixedCenterClientRef.current = {
        x: rect.left + rect.width * 0.5,
        y: rect.top + rect.height * 0.5,
      };
    };

    const updateFromClient = (clientX: number, clientY: number) => {
      const c = fixedCenterClientRef.current;
      const { dx, dy } = clientDeltaToStage(clientX - c.x, clientY - c.y);
      applyDisplacement(dx, dy, fixedKnobRef.current, fixedArrowRef.current, true);
    };

    const endAt = (id: number) => {
      if (id !== joyIdRef.current) return;
      joyIdRef.current = null;
      smoothVecRef.current.init = false;
      setFixedVisual(false, 0, 0, 0, false);
      propsRef.current.onJoystickVector(0, 0, false);
    };

    cacheRingCenter();
    window.addEventListener('resize', cacheRingCenter);

    if (SUPPORTS_POINTER) {
      const onDown = (e: PointerEvent) => {
        const now = performance.now();
        if (e.pointerId === boostIdRef.current) return;
        if (joyIdRef.current !== null && now - lastJoyEventMsRef.current < 1600) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (isHudInteractiveTarget(e.target)) return;
        e.stopPropagation();
        if (e.cancelable) e.preventDefault();
        soundEngine.unlock();
        joyIdRef.current = e.pointerId;
        lastJoyEventMsRef.current = now;
        smoothVecRef.current.init = false;
        cacheRingCenter();
        updateFromClient(e.clientX, e.clientY);
      };
      const onMove = (e: PointerEvent) => {
        if (e.pointerId !== joyIdRef.current) return;
        lastJoyEventMsRef.current = performance.now();
        if (e.cancelable) e.preventDefault();
        updateFromClient(e.clientX, e.clientY);
      };
      const onUp = (e: PointerEvent) => {
        if (e.pointerId !== joyIdRef.current) return;
        endAt(e.pointerId);
      };

      zone.addEventListener('pointerdown', onDown, { passive: false });
      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp, { passive: true });
      window.addEventListener('pointercancel', onUp, { passive: true });
      return () => {
        window.removeEventListener('resize', cacheRingCenter);
        zone.removeEventListener('pointerdown', onDown);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };
    }

    const onTouchStart = (e: TouchEvent) => {
      if (joyIdRef.current !== null) return;
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      const t = e.changedTouches[0];
      if (!t || t.identifier === boostIdRef.current) return;
      joyIdRef.current = t.identifier;
      smoothVecRef.current.init = false;
      cacheRingCenter();
      updateFromClient(t.clientX, t.clientY);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (joyIdRef.current === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === joyIdRef.current) {
          if (e.cancelable) e.preventDefault();
          updateFromClient(t.clientX, t.clientY);
          break;
        }
      }
    };
    const onTouchEnd = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === joyIdRef.current) {
          endAt(e.changedTouches[i].identifier);
          break;
        }
      }
    };

    zone.addEventListener('touchstart', onTouchStart, { passive: false });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('resize', cacheRingCenter);
      zone.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [controlPreset, applyDisplacement, clientDeltaToStage, setFixedVisual]);

  // --- INDEPENDENT MULTITOUCH BOOST BUTTON (+ optional Twin Pad side tap zone) ---
  useEffect(() => {
    const btn = boostBtnRef.current;
    const tapZone = controlPreset === 'tap' ? tapBoostZoneRef.current : null;
    const targets = [btn, tapZone].filter(Boolean) as HTMLElement[];
    if (targets.length === 0) return;

    const press = (id: number) => {
      const now = performance.now();
      if (id === joyIdRef.current) return false;
      if (boostIdRef.current !== null && now - lastBoostEventMsRef.current < 3500) return false;
      soundEngine.unlock();
      boostIdRef.current = id;
      lastBoostEventMsRef.current = now;
      setBoostVisual(true);
      propsRef.current.onBoostChange(true);
      return true;
    };

    const release = (id: number) => {
      if (id !== boostIdRef.current) return;
      boostIdRef.current = null;
      setBoostVisual(false);
      propsRef.current.onBoostChange(false);
    };

    if (SUPPORTS_POINTER) {
      const onDown = (e: PointerEvent) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.stopPropagation();
        if (e.cancelable) e.preventDefault();
        press(e.pointerId);
      };
      const onUp = (e: PointerEvent) => {
        if (e.pointerId !== boostIdRef.current) return;
        release(e.pointerId);
      };

      targets.forEach((el) => el.addEventListener('pointerdown', onDown, { passive: false }));
      window.addEventListener('pointerup', onUp, { passive: true });
      window.addEventListener('pointercancel', onUp, { passive: true });
      return () => {
        targets.forEach((el) => el.removeEventListener('pointerdown', onDown));
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };
    }

    const onTouchStart = (e: TouchEvent) => {
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      const t = e.changedTouches[0];
      if (t) press(t.identifier);
    };
    const onTouchEnd = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === boostIdRef.current) {
          release(e.changedTouches[i].identifier);
          break;
        }
      }
    };

    targets.forEach((el) => el.addEventListener('touchstart', onTouchStart, { passive: false }));
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      targets.forEach((el) => el.removeEventListener('touchstart', onTouchStart));
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [controlPreset, setBoostVisual]);

  return (
    <>
      {/* Dynamic Soft-Follow Floating Joystick (Floating & Twin Pad presets) */}
      {usesFloating && (
        <>
          <div
            ref={joyZoneRef}
            aria-label="Virtual joystick steering area"
            className="pointer-events-auto touch-none select-none absolute top-0 bottom-0 z-0"
            style={
              leftHanded
                ? { right: 0, width: controlPreset === 'tap' ? '50%' : '56%' }
                : { left: 0, width: controlPreset === 'tap' ? '50%' : '56%' }
            }
          />
          {controlPreset === 'tap' && (
            <div
              ref={tapBoostZoneRef}
              aria-label="Tap side to boost"
              className="pointer-events-auto touch-none select-none absolute top-0 bottom-0 z-0"
              style={leftHanded ? { left: 0, width: '50%' } : { right: 0, width: '50%' }}
            />
          )}
          <div
            ref={floatBaseRef}
            className="wz-joy-glass wz-joy-active pointer-events-none absolute top-0 left-0 z-10 rounded-full flex items-center justify-center will-change-transform"
            style={{
              width: BASE_DIAMETER,
              height: BASE_DIAMETER,
              opacity: 0,
              visibility: 'hidden',
              transform: 'translate3d(-200px, -200px, 0)',
            }}
          >
            <span className="w-[56%] h-[56%] rounded-full border border-[#ffaa2b]/25 pointer-events-none" />
            <div
              ref={floatArrowRef}
              className="absolute inset-0 pointer-events-none flex items-center justify-end pr-1"
              style={{ opacity: 0 }}
            >
              <span className="w-0 h-0 border-t-[5px] border-t-transparent border-b-[5px] border-b-transparent border-l-[8px] border-l-[#ffe066]" />
            </div>
            <div
              ref={floatKnobRef}
              className="wz-joy-knob absolute w-[36px] h-[36px] rounded-full flex items-center justify-center will-change-transform"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-white/55" />
            </div>
          </div>
        </>
      )}

      {/* Fixed Analog Joystick Preset — authentic Worms Zone thin orange ring */}
      {controlPreset === 'joystick' && (
        <div
          ref={fixedZoneRef}
          aria-label="Fixed virtual joystick"
          className="pointer-events-auto touch-none select-none absolute z-10 w-[196px] h-[196px] flex items-end"
          style={
            leftHanded
              ? {
                  right: 'env(safe-area-inset-right, 0px)',
                  bottom: 'env(safe-area-inset-bottom, 0px)',
                  justifyContent: 'flex-end',
                  paddingRight: 20,
                  paddingBottom: 16,
                }
              : {
                  left: 'env(safe-area-inset-left, 0px)',
                  bottom: 'env(safe-area-inset-bottom, 0px)',
                  justifyContent: 'flex-start',
                  paddingLeft: 20,
                  paddingBottom: 16,
                }
          }
        >
          <div
            ref={fixedRingRef}
            className="wz-joy-glass relative w-[112px] h-[112px] rounded-full flex items-center justify-center pointer-events-none"
          >
            <span className="w-[56%] h-[56%] rounded-full border border-[#ffaa2b]/22 pointer-events-none" />
            <div
              ref={fixedArrowRef}
              className="absolute inset-0 pointer-events-none flex items-center justify-end pr-1"
              style={{ opacity: 0 }}
            >
              <span className="w-0 h-0 border-t-[5px] border-t-transparent border-b-[5px] border-b-transparent border-l-[8px] border-l-[#ffe066]" />
            </div>
            <div
              ref={fixedKnobRef}
              className="wz-joy-knob absolute w-[36px] h-[36px] rounded-full flex items-center justify-center will-change-transform"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-white/55" />
            </div>
          </div>
        </div>
      )}

      {/* Independent Multitouch Circular BOOST Button — matching Worms Zone orange double-chevron ring */}
      <button
        ref={boostBtnRef}
        type="button"
        aria-label="Boost speed"
        className="wz-boost-btn pointer-events-auto touch-none select-none absolute z-20 rounded-full flex items-center justify-center cursor-pointer will-change-transform"
        style={{
          width: 'clamp(72px, 17vmin, 88px)',
          height: 'clamp(72px, 17vmin, 88px)',
          bottom: 'calc(18px + env(safe-area-inset-bottom, 0px))',
          ...(leftHanded
            ? { left: 'calc(20px + env(safe-area-inset-left, 0px))' }
            : { right: 'calc(20px + env(safe-area-inset-right, 0px))' }),
        }}
      >
        <svg
          width="36"
          height="36"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-[#ffaa1d] drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)] pointer-events-none"
        >
          <path d="M5 13 L12 6 L19 13" />
          <path d="M5 19 L12 12 L19 19" />
        </svg>
      </button>
    </>
  );
}
