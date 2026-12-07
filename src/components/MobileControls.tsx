import React, { useCallback, useEffect, useRef } from 'react';
import type { ControlPreset } from '../game/types';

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

const DEFAULT_MAX_RADIUS = 46;
const DEFAULT_DEADZONE = 0.08;
const BASE_DIAMETER = 116;
const BASE_HALF = BASE_DIAMETER / 2;

const SUPPORTS_POINTER =
  typeof window !== 'undefined' && typeof window.PointerEvent !== 'undefined';

/**
 * Professional Worms Zone.io-inspired mobile control layer:
 * - Dynamic floating analog joystick on the left 65% of the screen (stationary base on drag)
 * - Fixed analog joystick preset option
 * - Independent multitouch circular BOOST button inside mobile safe areas
 * - Zero React re-renders during drag/boost (updates DOM transforms directly via refs)
 * - Legacy Android 5 touch fallback when PointerEvent is unavailable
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

  // Active pointer / touch IDs (independent for rock-solid multitouch)
  const joyIdRef = useRef<number | null>(null);
  const boostIdRef = useRef<number | null>(null);
  const originStageRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastAngleRef = useRef<number>(0);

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
      // Root stage is rotated +90deg clockwise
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

  const setFloatVisible = useCallback((visible: boolean, stageX = 0, stageY = 0) => {
    const base = floatBaseRef.current;
    if (!base) return;
    if (visible) {
      base.style.visibility = 'visible';
      base.style.opacity = '1';
      base.style.transform = `translate3d(${stageX - BASE_HALF}px, ${stageY - BASE_HALF}px, 0) scale(1)`;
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
        knob.style.transform = `translate3d(${kx}px, ${ky}px, 0) scale(${active ? 1.05 : 1})`;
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
      const effectiveDz = Math.max(0.03, Math.min(0.16, dz / Math.pow(sens, 0.45)));
      const dist = Math.hypot(dx, dy);
      const clamped = dist > maxR ? maxR : dist;
      const angle = dist > 0.001 ? Math.atan2(dy, dx) : lastAngleRef.current;
      const kx = dist > 0.5 ? Math.cos(angle) * clamped : 0;
      const ky = dist > 0.5 ? Math.sin(angle) * clamped : 0;

      // Apply power response curve past deadzone:
      // sens < 1 => exponent > 1 (precise inner travel), sens > 1 => exponent < 1 (snappy quick-turn)
      const mag = clamped / maxR;
      const pastDeadzone = mag > effectiveDz;

      if (pastDeadzone) {
        const t = Math.min(1, Math.max(0, (mag - effectiveDz) / (1 - effectiveDz)));
        const curvedMag = Math.max(0.03, Math.pow(t, 1 / sens));
        lastAngleRef.current = angle;
        emit(Math.cos(angle) * curvedMag, Math.sin(angle) * curvedMag, true);
      } else {
        // Inside deadzone: keep joystick active visually without jittering heading
        emit(0, 0, true);
      }

      if (isFixed) {
        setFixedVisual(true, kx, ky, angle, pastDeadzone);
      } else {
        if (knobEl) {
          knobEl.style.transform = `translate3d(${kx}px, ${ky}px, 0) scale(1.04)`;
        }
        if (arrowEl) {
          arrowEl.style.opacity = pastDeadzone ? '1' : '0';
          arrowEl.style.transform = `rotate(${angle}rad)`;
        }
      }
    },
    [setFixedVisual]
  );

  const releaseAll = useCallback(() => {
    if (joyIdRef.current !== null) {
      joyIdRef.current = null;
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

  // Global safety cleanup on blur, visibility change, orientation, or unmount
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) releaseAll();
    };
    window.addEventListener('blur', releaseAll);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('blur', releaseAll);
      document.removeEventListener('visibilitychange', onVis);
      releaseAll();
    };
  }, [releaseAll]);

  // Reset active drags if preset, handedness, or rotation flips mid-game
  useEffect(() => {
    releaseAll();
  }, [controlPreset, leftHanded, isRotated, releaseAll]);

  // --- FLOATING JOYSTICK LISTENERS (Left 65% of screen, stationary base during drag) ---
  useEffect(() => {
    if (controlPreset !== 'floating') return;
    const zone = joyZoneRef.current;
    if (!zone) return;

    const startAt = (id: number, clientX: number, clientY: number) => {
      if (joyIdRef.current !== null) return false;
      joyIdRef.current = id;
      const pt = clientToStage(clientX, clientY);
      originStageRef.current = pt;
      setFloatVisible(true, pt.x, pt.y);
      if (floatKnobRef.current) {
        floatKnobRef.current.style.transform = 'translate3d(0px, 0px, 0) scale(1.04)';
      }
      if (floatArrowRef.current) {
        floatArrowRef.current.style.opacity = '0';
      }
      propsRef.current.onJoystickVector(0, 0, true);
      return true;
    };

    const moveAt = (id: number, clientX: number, clientY: number) => {
      if (id !== joyIdRef.current) return;
      const pt = clientToStage(clientX, clientY);
      // Base remains strictly stationary at initial touch position
      const dx = pt.x - originStageRef.current.x;
      const dy = pt.y - originStageRef.current.y;
      applyDisplacement(dx, dy, floatKnobRef.current, floatArrowRef.current, false);
    };

    const endAt = (id: number) => {
      if (id !== joyIdRef.current) return;
      joyIdRef.current = null;
      setFloatVisible(false);
      propsRef.current.onJoystickVector(0, 0, false);
    };

    if (SUPPORTS_POINTER) {
      const onDown = (e: PointerEvent) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.stopPropagation();
        e.preventDefault();
        if (startAt(e.pointerId, e.clientX, e.clientY)) {
          try {
            zone.setPointerCapture(e.pointerId);
          } catch {
            // Ignore in restricted webviews
          }
        }
      };
      const onMove = (e: PointerEvent) => {
        if (e.pointerId !== joyIdRef.current) return;
        e.stopPropagation();
        e.preventDefault();
        moveAt(e.pointerId, e.clientX, e.clientY);
      };
      const onUp = (e: PointerEvent) => {
        if (e.pointerId !== joyIdRef.current) return;
        e.stopPropagation();
        try {
          if (zone.hasPointerCapture(e.pointerId)) zone.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
        endAt(e.pointerId);
      };

      zone.addEventListener('pointerdown', onDown, { passive: false });
      zone.addEventListener('pointermove', onMove, { passive: false });
      zone.addEventListener('pointerup', onUp, { passive: true });
      zone.addEventListener('pointercancel', onUp, { passive: true });
      zone.addEventListener('lostpointercapture', onUp, { passive: true });

      return () => {
        zone.removeEventListener('pointerdown', onDown);
        zone.removeEventListener('pointermove', onMove);
        zone.removeEventListener('pointerup', onUp);
        zone.removeEventListener('pointercancel', onUp);
        zone.removeEventListener('lostpointercapture', onUp);
      };
    }

    // Legacy Android 5 fallback (when window.PointerEvent is unavailable)
    const onTouchStart = (e: TouchEvent) => {
      e.stopPropagation();
      e.preventDefault();
      const t = e.changedTouches[0];
      if (t) startAt(t.identifier, t.clientX, t.clientY);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (joyIdRef.current === null) return;
      e.stopPropagation();
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === joyIdRef.current) {
          moveAt(t.identifier, t.clientX, t.clientY);
          break;
        }
      }
    };
    const onTouchEnd = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === joyIdRef.current) {
          e.stopPropagation();
          endAt(t.identifier);
          break;
        }
      }
    };

    zone.addEventListener('touchstart', onTouchStart, { passive: false });
    zone.addEventListener('touchmove', onTouchMove, { passive: false });
    zone.addEventListener('touchend', onTouchEnd, { passive: true });
    zone.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      zone.removeEventListener('touchstart', onTouchStart);
      zone.removeEventListener('touchmove', onTouchMove);
      zone.removeEventListener('touchend', onTouchEnd);
      zone.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [controlPreset, applyDisplacement, clientToStage, setFloatVisible]);

  // --- FIXED JOYSTICK LISTENERS (Optional preset in Settings) ---
  useEffect(() => {
    if (controlPreset !== 'joystick') return;
    const zone = fixedZoneRef.current;
    if (!zone) return;

    const updateFromClient = (clientX: number, clientY: number) => {
      const ring = fixedRingRef.current;
      if (!ring) return;
      const rect = ring.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const { dx, dy } = clientDeltaToStage(clientX - cx, clientY - cy);
      applyDisplacement(dx, dy, fixedKnobRef.current, fixedArrowRef.current, true);
    };

    const endAt = (id: number) => {
      if (id !== joyIdRef.current) return;
      joyIdRef.current = null;
      setFixedVisual(false, 0, 0, 0, false);
      propsRef.current.onJoystickVector(0, 0, false);
    };

    if (SUPPORTS_POINTER) {
      const onDown = (e: PointerEvent) => {
        if (joyIdRef.current !== null) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.stopPropagation();
        e.preventDefault();
        joyIdRef.current = e.pointerId;
        try {
          zone.setPointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
        updateFromClient(e.clientX, e.clientY);
      };
      const onMove = (e: PointerEvent) => {
        if (e.pointerId !== joyIdRef.current) return;
        e.stopPropagation();
        e.preventDefault();
        updateFromClient(e.clientX, e.clientY);
      };
      const onUp = (e: PointerEvent) => {
        if (e.pointerId !== joyIdRef.current) return;
        e.stopPropagation();
        try {
          if (zone.hasPointerCapture(e.pointerId)) zone.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
        endAt(e.pointerId);
      };

      zone.addEventListener('pointerdown', onDown, { passive: false });
      zone.addEventListener('pointermove', onMove, { passive: false });
      zone.addEventListener('pointerup', onUp, { passive: true });
      zone.addEventListener('pointercancel', onUp, { passive: true });
      zone.addEventListener('lostpointercapture', onUp, { passive: true });
      return () => {
        zone.removeEventListener('pointerdown', onDown);
        zone.removeEventListener('pointermove', onMove);
        zone.removeEventListener('pointerup', onUp);
        zone.removeEventListener('pointercancel', onUp);
        zone.removeEventListener('lostpointercapture', onUp);
      };
    }

    const onTouchStart = (e: TouchEvent) => {
      if (joyIdRef.current !== null) return;
      e.stopPropagation();
      e.preventDefault();
      const t = e.changedTouches[0];
      if (!t) return;
      joyIdRef.current = t.identifier;
      updateFromClient(t.clientX, t.clientY);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (joyIdRef.current === null) return;
      e.stopPropagation();
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === joyIdRef.current) {
          updateFromClient(t.clientX, t.clientY);
          break;
        }
      }
    };
    const onTouchEnd = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === joyIdRef.current) {
          e.stopPropagation();
          endAt(e.changedTouches[i].identifier);
          break;
        }
      }
    };

    zone.addEventListener('touchstart', onTouchStart, { passive: false });
    zone.addEventListener('touchmove', onTouchMove, { passive: false });
    zone.addEventListener('touchend', onTouchEnd, { passive: true });
    zone.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      zone.removeEventListener('touchstart', onTouchStart);
      zone.removeEventListener('touchmove', onTouchMove);
      zone.removeEventListener('touchend', onTouchEnd);
      zone.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [controlPreset, applyDisplacement, clientDeltaToStage, setFixedVisual]);

  // --- INDEPENDENT MULTITOUCH BOOST BUTTON ---
  useEffect(() => {
    const btn = boostBtnRef.current;
    if (!btn) return;

    const press = (id: number) => {
      if (boostIdRef.current !== null) return false;
      boostIdRef.current = id;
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
        e.preventDefault();
        if (press(e.pointerId)) {
          try {
            btn.setPointerCapture(e.pointerId);
          } catch {
            // Ignore
          }
        }
      };
      const onMove = (e: PointerEvent) => {
        if (e.pointerId === boostIdRef.current) {
          e.stopPropagation();
          e.preventDefault();
        }
      };
      const onUp = (e: PointerEvent) => {
        if (e.pointerId !== boostIdRef.current) return;
        e.stopPropagation();
        try {
          if (btn.hasPointerCapture(e.pointerId)) btn.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
        release(e.pointerId);
      };

      btn.addEventListener('pointerdown', onDown, { passive: false });
      btn.addEventListener('pointermove', onMove, { passive: false });
      btn.addEventListener('pointerup', onUp, { passive: true });
      btn.addEventListener('pointercancel', onUp, { passive: true });
      btn.addEventListener('lostpointercapture', onUp, { passive: true });
      return () => {
        btn.removeEventListener('pointerdown', onDown);
        btn.removeEventListener('pointermove', onMove);
        btn.removeEventListener('pointerup', onUp);
        btn.removeEventListener('pointercancel', onUp);
        btn.removeEventListener('lostpointercapture', onUp);
      };
    }

    const onTouchStart = (e: TouchEvent) => {
      e.stopPropagation();
      e.preventDefault();
      const t = e.changedTouches[0];
      if (t) press(t.identifier);
    };
    const onTouchEnd = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === boostIdRef.current) {
          e.stopPropagation();
          release(e.changedTouches[i].identifier);
          break;
        }
      }
    };

    btn.addEventListener('touchstart', onTouchStart, { passive: false });
    btn.addEventListener('touchend', onTouchEnd, { passive: true });
    btn.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      btn.removeEventListener('touchstart', onTouchStart);
      btn.removeEventListener('touchend', onTouchEnd);
      btn.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [setBoostVisual]);

  return (
    <>
      {/* Dynamic Floating Virtual Analog Joystick — Left 65% of screen (mirrored if left-handed) */}
      {controlPreset === 'floating' && (
        <>
          <div
            ref={joyZoneRef}
            aria-label="Virtual joystick steering area"
            className="pointer-events-auto touch-none select-none absolute top-0 bottom-0 z-0"
            style={leftHanded ? { right: 0, width: '65%' } : { left: 0, width: '65%' }}
          />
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
            {/* Subtle glowing inner guide ring */}
            <span className="w-[62%] h-[62%] rounded-full border border-sky-300/20 pointer-events-none" />
            {/* Cardinal tick dots */}
            <span className="absolute top-2 w-1.5 h-1.5 rounded-full bg-sky-200/45" />
            <span className="absolute bottom-2 w-1.5 h-1.5 rounded-full bg-sky-200/45" />
            <span className="absolute left-2 w-1.5 h-1.5 rounded-full bg-sky-200/45" />
            <span className="absolute right-2 w-1.5 h-1.5 rounded-full bg-sky-200/45" />
            {/* Rotating directional glow wedge along outer rim */}
            <div
              ref={floatArrowRef}
              className="absolute inset-0 pointer-events-none flex items-center justify-end pr-1"
              style={{ opacity: 0 }}
            >
              <span className="w-0 h-0 border-t-[5px] border-t-transparent border-b-[5px] border-b-transparent border-l-[7px] border-l-[#6be2ff] drop-shadow-[0_0_5px_rgba(107,226,255,0.9)]" />
            </div>
            {/* Responsive inner glass thumbstick knob */}
            <div
              ref={floatKnobRef}
              className="wz-joy-knob absolute w-[48px] h-[48px] rounded-full flex items-center justify-center will-change-transform"
            >
              <span className="w-4 h-4 rounded-full bg-sky-200/35 border border-white/40" />
            </div>
          </div>
        </>
      )}

      {/* Optional Fixed Analog Joystick Preset (same dark-glass styling & zero-rerender refs) */}
      {controlPreset === 'joystick' && (
        <div
          ref={fixedZoneRef}
          aria-label="Fixed virtual joystick"
          className="pointer-events-auto touch-none select-none absolute z-10 w-[168px] h-[168px] flex items-end"
          style={
            leftHanded
              ? {
                  right: 'env(safe-area-inset-right, 0px)',
                  bottom: 'env(safe-area-inset-bottom, 0px)',
                  justifyContent: 'flex-end',
                  paddingRight: 16,
                  paddingBottom: 14,
                }
              : {
                  left: 'env(safe-area-inset-left, 0px)',
                  bottom: 'env(safe-area-inset-bottom, 0px)',
                  justifyContent: 'flex-start',
                  paddingLeft: 16,
                  paddingBottom: 14,
                }
          }
        >
          <div
            ref={fixedRingRef}
            className="wz-joy-glass relative w-[112px] h-[112px] rounded-full flex items-center justify-center pointer-events-none"
          >
            <span className="w-[62%] h-[62%] rounded-full border border-sky-300/20 pointer-events-none" />
            <span className="absolute top-2 w-1.5 h-1.5 rounded-full bg-sky-200/40" />
            <span className="absolute bottom-2 w-1.5 h-1.5 rounded-full bg-sky-200/40" />
            <span className="absolute left-2 w-1.5 h-1.5 rounded-full bg-sky-200/40" />
            <span className="absolute right-2 w-1.5 h-1.5 rounded-full bg-sky-200/40" />
            <div
              ref={fixedArrowRef}
              className="absolute inset-0 pointer-events-none flex items-center justify-end pr-1"
              style={{ opacity: 0 }}
            >
              <span className="w-0 h-0 border-t-[5px] border-t-transparent border-b-[5px] border-b-transparent border-l-[7px] border-l-[#6be2ff]" />
            </div>
            <div
              ref={fixedKnobRef}
              className="wz-joy-knob absolute w-[46px] h-[46px] rounded-full flex items-center justify-center will-change-transform"
            >
              <span className="w-3.5 h-3.5 rounded-full bg-sky-200/35 border border-white/40" />
            </div>
          </div>
        </div>
      )}

      {/* Independent Multitouch Circular BOOST Button (inside mobile safe areas) */}
      <button
        ref={boostBtnRef}
        type="button"
        aria-label="Boost speed"
        className="wz-boost-btn pointer-events-auto touch-none select-none absolute z-20 rounded-full flex flex-col items-center justify-center cursor-pointer will-change-transform"
        style={{
          width: 'clamp(70px, 16.5vmin, 86px)',
          height: 'clamp(70px, 16.5vmin, 86px)',
          bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))',
          ...(leftHanded
            ? { left: 'calc(18px + env(safe-area-inset-left, 0px))' }
            : { right: 'calc(18px + env(safe-area-inset-right, 0px))' }),
        }}
      >
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-[#ffd24d] -mb-0.5 pointer-events-none"
        >
          <path d="M5 14 L12 7 L19 14" />
          <path d="M5 19 L12 12 L19 19" />
        </svg>
        <span className="text-[9px] font-black tracking-wider text-white/90 leading-none pointer-events-none">
          BOOST
        </span>
      </button>
    </>
  );
}
