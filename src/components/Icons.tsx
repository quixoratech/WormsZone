import React, { useEffect, useRef } from 'react';
import { POTION_INFO } from '../game/data';
import { drawWormFace, getWormSegmentStamps } from '../game/sprites';
import type { CustomAppearance, PotionType, WormSkin } from '../game/types';

export function CoinIcon({ size = 26, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="wzCoinRim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff4a3" />
          <stop offset="45%" stopColor="#ffc800" />
          <stop offset="100%" stopColor="#c46600" />
        </linearGradient>
      </defs>
      <circle cx="20" cy="20" r="18" fill="url(#wzCoinRim)" stroke="#7a3b00" strokeWidth="2.2" />
      <circle cx="20" cy="20" r="14" fill="#ffd92e" stroke="#cf7c00" strokeWidth="1.6" />
      {/* Cheeky winking worm face */}
      <ellipse cx="15" cy="17" rx="3.3" ry="2.4" fill="#9c4e00" />
      <circle cx="24.5" cy="17" r="3.4" fill="#9c4e00" />
      <circle cx="15.5" cy="17.2" r="1.2" fill="#ffe875" />
      <circle cx="25.2" cy="16.8" r="1.4" fill="#ffe875" />
      <path d="M13 22.5 Q20 30 27 22.5 Z" fill="#9c4e00" />
    </svg>
  );
}

export function AppleIcon({ size = 26, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="wzApple" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#ff8a7a" />
          <stop offset="50%" stopColor="#e61f1f" />
          <stop offset="100%" stopColor="#8a0909" />
        </radialGradient>
      </defs>
      <path d="M20 11 C20 6 24 4 25 4" stroke="#693b14" strokeWidth="3" strokeLinecap="round" fill="none" />
      <ellipse cx="26" cy="9" rx="6" ry="3.2" transform="rotate(-24 26 9)" fill="#4cd12e" />
      <path
        d="M20 12 C12 9 6 15 6 23 C6 32 13 37 18 36 C19.5 35.6 20.5 35.6 22 36 C27 37 34 32 34 23 C34 15 28 9 20 12 Z"
        fill="url(#wzApple)"
        stroke="#6e0707"
        strokeWidth="1.6"
      />
      <ellipse cx="13.5" cy="18.5" rx="3.2" ry="5.2" transform="rotate(-20 13.5 18.5)" fill="rgba(255,255,255,0.42)" />
    </svg>
  );
}

export function KettlebellIcon({ size = 22, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="wzKb" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#c4d9eb" />
          <stop offset="55%" stopColor="#7c9db8" />
          <stop offset="100%" stopColor="#435d75" />
        </linearGradient>
      </defs>
      <path d="M13 15 C13 6 27 6 27 15" fill="none" stroke="#9db9cf" strokeWidth="4.2" strokeLinecap="round" />
      <path d="M9 17 C7 22 6 31 11 35 L29 35 C34 31 33 22 31 17 Z" fill="url(#wzKb)" stroke="#2c3f52" strokeWidth="1.8" />
      <text x="20" y="29" textAnchor="middle" fill="#2c4154" fontSize="10" fontWeight="900" fontFamily="Nunito, sans-serif">
        50
      </text>
    </svg>
  );
}

export function TrophyIcon({
  size = 64,
  rank,
  className = '',
}: {
  size?: number;
  rank?: number;
  className?: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="wzGoldT" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff280" />
          <stop offset="48%" stopColor="#ffc000" />
          <stop offset="100%" stopColor="#d47200" />
        </linearGradient>
      </defs>
      <path d="M18 18 H8 C6 33 14 42 24 41" fill="none" stroke="#f5a600" strokeWidth="6" strokeLinecap="round" />
      <path d="M62 18 H72 C74 33 66 42 56 41" fill="none" stroke="#f5a600" strokeWidth="6" strokeLinecap="round" />
      <path
        d="M18 12 H62 V34 C62 49 51 56 40 56 C29 56 18 49 18 34 Z"
        fill="url(#wzGoldT)"
        stroke="#8f4a00"
        strokeWidth="2.5"
      />
      <rect x="34" y="55" width="12" height="10" fill="#e08800" />
      <rect x="22" y="64" width="36" height="8" rx="3.5" fill="url(#wzGoldT)" stroke="#8f4a00" strokeWidth="2" />
      {rank !== undefined && (
        <>
          <path d="M27 28 L31 38 H49 L53 28 L46 32 L40 24 L34 32 Z" fill="#fff9db" />
          <text
            x="40"
            y="43"
            textAnchor="middle"
            fill="#8a3f00"
            fontSize={rank >= 100 ? '11' : '14'}
            fontWeight="900"
            fontFamily="Nunito, sans-serif"
          >
            {rank}
          </text>
        </>
      )}
    </svg>
  );
}

export function PotionBottleSvg({ type, size = 56 }: { type: PotionType; size?: number }) {
  const info = POTION_INFO[type];
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id={`pot_${type}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={info.liquid2} />
          <stop offset="65%" stopColor={info.liquid} />
          <stop offset="100%" stopColor="#1b1830" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="36" r="24" fill={info.glow} opacity="0.45" />
      <g transform="translate(32 34) rotate(12)">
        <rect x="-7" y="-27" width="14" height="9" rx="2.5" fill="#c97d36" stroke="#63360e" strokeWidth="1.5" />
        <rect x="-9" y="-19" width="18" height="6" rx="2.5" fill="#e4f7ff" />
        {type === 'radar' ? (
          <path
            d="M-6 -13 L-18 14 Q-18 21 0 21 Q18 21 18 14 L6 -13 Z"
            fill={`url(#pot_${type})`}
            stroke="#e8fbff"
            strokeWidth="2.4"
          />
        ) : type === 'speed' ? (
          <path
            d="M0 -15 L19 2 L0 21 L-19 2 Z"
            fill={`url(#pot_${type})`}
            stroke="#e8fbff"
            strokeWidth="2.4"
          />
        ) : (
          <circle cx="0" cy="4" r="17.5" fill={`url(#pot_${type})`} stroke="#e8fbff" strokeWidth="2.4" />
        )}
        {type === 'magnet' && (
          <path d="M0 -13.5 A17.5 17.5 0 0 1 0 21.5 Z" fill="#29b6ff" opacity="0.92" />
        )}
        <ellipse cx="-6.5" cy="-2" rx="4" ry="8" transform="rotate(18 -6.5 -2)" fill="rgba(255,255,255,0.5)" />
      </g>
    </svg>
  );
}

export function PotionBadgeIcon({ type, size = 18 }: { type: PotionType; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {type === 'magnet' && (
        <path
          d="M6 4 V12 A6 6 0 0 0 18 12 V4 H14 V12 A2 2 0 0 1 10 12 V4 Z"
          fill="#ffdf4d"
          stroke="#102552"
          strokeWidth="1.4"
        />
      )}
      {type === 'multiplier' && (
        <text x="12" y="16.5" textAnchor="middle" fill="#ffdf4d" fontSize="13" fontWeight="900">
          ×5
        </text>
      )}
      {type === 'radar' && (
        <g stroke="#ffdf4d" strokeWidth="2" fill="none">
          <circle cx="12" cy="12" r="7" />
          <circle cx="12" cy="12" r="3" />
          <line x1="12" y1="12" x2="18" y2="6" />
        </g>
      )}
      {type === 'speed' && (
        <path d="M5 15 L12 8 L19 15 M5 19 L12 12 L19 19" stroke="#ffdf4d" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {type === 'mobility' && (
        <path d="M6 16 A6 6 0 1 1 17 12 M17 12 L19 8 M17 12 L13 11" stroke="#ffdf4d" strokeWidth="2.3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {type === 'zoom' && (
        <g stroke="#ffdf4d" strokeWidth="2.2" fill="none" strokeLinecap="round">
          <circle cx="10.5" cy="10.5" r="5.5" />
          <line x1="15" y1="15" x2="20" y2="20" />
          <line x1="8.5" y1="10.5" x2="12.5" y2="10.5" />
          <line x1="10.5" y1="8.5" x2="10.5" y2="12.5" />
        </g>
      )}
    </svg>
  );
}

/**
 * Glossy arcade title lockup:
 * "কিরে ফকিন্নি, ডিম ?
 *  🥹"
 */
export function WormsZoneLogo({ className = '' }: { className?: string }) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center select-none leading-none ${className}`}
      role="img"
      aria-label="কিরে ফকিন্নি, ডিম ? 🥹"
    >
      <div className="relative px-3.5 sm:px-5 py-1.5 sm:py-2 rounded-2xl bg-gradient-to-b from-[#4c2e82]/92 via-[#311c5c]/94 to-[#1f103d]/96 border-[2.5px] border-[#ffd84d]/85 shadow-[0_5px_0_rgba(22,9,46,0.9),0_10px_22px_rgba(0,0,0,0.45)]">
        <span
          className="absolute top-1 left-3 right-3 h-1.5 rounded-full bg-white/25 pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="font-extrabold tracking-tight whitespace-nowrap text-[18px] sm:text-[26px] md:text-[31px] leading-[1.2]"
          style={{
            fontFamily: "'Hind Siliguri', 'Noto Sans Bengali', 'Fredoka', system-ui, sans-serif",
            background: 'linear-gradient(180deg, #fff9b0 0%, #ffd426 48%, #ff8800 100%)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            filter: 'drop-shadow(0 2px 0 #6e2800) drop-shadow(0 3px 6px rgba(0,0,0,0.65))',
          }}
        >
          কিরে ফকিন্নি, ডিম ?
        </div>
      </div>
      <div
        className="text-[26px] sm:text-[34px] md:text-[40px] -mt-1 drop-shadow-[0_4px_6px_rgba(0,0,0,0.65)]"
        aria-hidden="true"
      >
        🥹
      </div>
    </div>
  );
}

/**
 * Renders a crisp mini canvas portrait of a worm's face or full curved body.
 */
export function WormPreviewCanvas({
  skin,
  custom,
  mode = 'face',
  width = 88,
  height = 88,
  className = '',
}: {
  skin: WormSkin;
  custom?: CustomAppearance;
  mode?: 'face' | 'body' | 'strip';
  width?: number;
  height?: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const baseEff: WormSkin =
      skin.id === 'mony' && custom
        ? {
            ...skin,
            primary: custom.color,
            secondary: custom.secondary,
            pattern: custom.pattern,
            eyeStyle: custom.eyeStyle,
            mouthStyle: custom.mouthStyle,
          }
        : skin;
    const eff: WormSkin =
      custom && custom.accessory && custom.accessory !== 'none'
        ? { ...baseEff, headAccessory: custom.accessory }
        : baseEff;

    const stamps = getWormSegmentStamps(
      `${eff.id}_${eff.primary}_${eff.secondary}_${eff.pattern}`,
      eff.primary,
      eff.secondary,
      eff.accent,
      eff.pattern
    );

    ctx.clearRect(0, 0, width, height);

    if (mode === 'face') {
      const r = Math.min(width, height) * 0.37;
      const d = r * 2.46;
      ctx.drawImage(stamps[0], width / 2 - d / 2, height / 2 - d / 2, d, d);
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.rotate(Math.PI / 2);
      drawWormFace(ctx, r, eff.eyeStyle, eff.mouthStyle, eff.accent, eff.headAccessory, 0, 0);
      ctx.restore();
    } else if (mode === 'strip') {
      const r = height * 0.32;
      const d = r * 2.46;
      const count = 14;
      const startX = r + 6;
      const endX = width - r - 10;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const x = startX + (endX - startX) * t;
        const y = height / 2 + Math.sin(t * Math.PI * 2.2) * (height * 0.08);
        ctx.drawImage(stamps[i & 3], x - d / 2, y - d / 2, d, d);
      }
      ctx.save();
      ctx.translate(endX, height / 2 + Math.sin(Math.PI * 2.2) * (height * 0.08));
      drawWormFace(ctx, r, eff.eyeStyle, eff.mouthStyle, eff.accent, eff.headAccessory, 0, 0);
      ctx.restore();
    } else {
      // Diagonal pedestal worm body (matches Workshop screenshots 3, 13, 17, 18!)
      const r = Math.min(width, height) * 0.145;
      const d = r * 2.46;
      const count = 16;
      for (let i = count - 1; i >= 0; i--) {
        const t = i / (count - 1);
        const x = width * 0.62 - t * width * 0.3 + Math.sin(t * Math.PI * 1.4) * 10;
        const y = height * 0.78 - t * height * 0.56;
        ctx.drawImage(stamps[i & 3], x - d / 2, y - d / 2, d, d);
      }
      ctx.save();
      ctx.translate(width * 0.62, height * 0.78);
      ctx.rotate(1.18);
      drawWormFace(ctx, r, eff.eyeStyle, eff.mouthStyle, eff.accent, eff.headAccessory, 0, 0);
      ctx.restore();
    }
  }, [skin, custom, mode, width, height]);

  return <canvas ref={ref} width={width} height={height} className={className} />;
}

export function CloseOrangeButton({ onClick, label = 'Close' }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="wz-btn-orange w-10 h-10 rounded-xl flex items-center justify-center shrink-0 cursor-pointer"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" stroke="#ffffff" strokeWidth="4" strokeLinecap="round">
        <line x1="6" y1="6" x2="18" y2="18" />
        <line x1="18" y1="6" x2="6" y2="18" />
      </svg>
    </button>
  );
}
