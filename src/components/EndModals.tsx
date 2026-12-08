import React, { useEffect, useRef, useState } from 'react';
import { formatDuration, tr } from '../game/data';
import type { RunSummary } from '../game/types';
import { CloseOrangeButton, CoinIcon, KettlebellIcon, TrophyIcon } from './Icons';

const REVIVE_COST = 250;
const COUNTDOWN_TOTAL = 5;
const RING_RADIUS = 40;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const stopBubble = (e: React.SyntheticEvent) => {
  e.stopPropagation();
};

export function LastChanceModal({
  summary,
  playerCoins,
  lang,
  onRevive,
  onSkip,
}: {
  summary: RunSummary;
  playerCoins: number;
  lang: string;
  onRevive: () => void;
  onSkip: () => void;
}) {
  const [sec, setSec] = useState(COUNTDOWN_TOTAL);
  const onSkipRef = useRef(onSkip);
  onSkipRef.current = onSkip;

  useEffect(() => {
    setSec(COUNTDOWN_TOTAL);
    const id = window.setInterval(() => {
      setSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          onSkipRef.current();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const canAfford = playerCoins >= REVIVE_COST;
  const progress = Math.max(0, Math.min(1, sec / COUNTDOWN_TOTAL));
  const dashOffset = RING_CIRCUMFERENCE * (1 - progress);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tr(lang, 'lastChance')}
      onTouchStart={stopBubble}
      onTouchMove={stopBubble}
      onTouchEnd={stopBubble}
      onPointerDown={stopBubble}
      onWheel={stopBubble}
      className="absolute inset-0 z-50 bg-[#050d26]/88 touch-auto overflow-y-auto overscroll-contain wz-scroll p-[max(10px,env(safe-area-inset-top))] sm:p-4"
    >
      <div className="min-h-full w-full max-w-lg mx-auto flex flex-col items-center justify-center text-center py-2 px-2">
        <h2 className="font-display text-[clamp(1.35rem,5.2vmin,2.35rem)] font-bold text-[#ffe838] wz-text-stroke leading-tight">
          {tr(lang, 'lastChance')}
        </h2>
        <p className="mt-0.5 text-[clamp(0.72rem,2.6vmin,1rem)] font-bold text-white/90 leading-snug">
          {tr(lang, 'dontLose')}
        </p>

        {/* Fluid 1:1 countdown ring with mathematically centered SVG text for all resolutions & orientations */}
        <div className="relative shrink-0 aspect-square w-[clamp(62px,18vmin,104px)] h-[clamp(62px,18vmin,104px)] my-[clamp(6px,2vmin,16px)] flex items-center justify-center">
          <svg
            className="block w-full h-full overflow-visible"
            viewBox="0 0 100 100"
            preserveAspectRatio="xMidYMid meet"
            aria-hidden="true"
          >
            <circle
              cx="50"
              cy="50"
              r={RING_RADIUS}
              fill="rgba(255,255,255,0.09)"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="8"
            />
            <circle
              cx="50"
              cy="50"
              r={RING_RADIUS}
              fill="none"
              stroke={sec <= 2 ? '#ff6b4a' : '#ffe838'}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 50 50)"
              className="transition-[stroke-dashoffset,stroke] duration-300 ease-linear"
            />
            <text
              key={sec}
              x="50"
              y="52"
              textAnchor="middle"
              dominantBaseline="central"
              fill={sec <= 2 ? '#ffdf6b' : '#ffe838'}
              stroke="rgba(0,0,0,0.72)"
              strokeWidth="6"
              strokeLinejoin="round"
              paintOrder="stroke"
              fontSize="44"
              fontWeight="700"
              className="font-display select-none"
            >
              {sec}
            </text>
          </svg>
          <span className="sr-only" aria-live="polite">
            {sec}
          </span>
        </div>

        {/* Rank + Weight */}
        <div className="flex items-center justify-center flex-wrap gap-2.5 sm:gap-3 mb-2 sm:mb-3">
          <div className="flex items-center gap-1.5 bg-black/40 border border-white/10 px-3 sm:px-4 py-1 rounded-xl">
            <TrophyIcon size={22} />
            <span className="text-base sm:text-2xl font-black tabular-nums leading-none">
              {summary.rank}
            </span>
          </div>
          <div className="flex items-center gap-1.5 bg-black/40 border border-white/10 px-3 sm:px-4 py-1 rounded-xl">
            <KettlebellIcon size={20} />
            <span className="text-base sm:text-2xl font-black tabular-nums leading-none">
              {summary.mass.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 sm:gap-2 w-full max-w-md text-[11px] sm:text-sm font-extrabold mb-2.5 sm:mb-4">
          <div className="flex items-center justify-between bg-[#081533]/88 px-2.5 sm:px-3 py-1.5 rounded-lg">
            <span>{tr(lang, 'collected')}</span>
            <span className="flex items-center gap-1 text-[#ffe838] tabular-nums">
              <CoinIcon size={14} /> {summary.coinsCollected}
            </span>
          </div>
          <div className="flex items-center justify-between bg-[#081533]/88 px-2.5 sm:px-3 py-1.5 rounded-lg">
            <span>{tr(lang, 'defeated')}</span>
            <span className="text-[#ffe838] tabular-nums">{summary.defeated}</span>
          </div>
          <div className="flex items-center justify-between bg-[#081533]/88 px-2.5 sm:px-3 py-1.5 rounded-lg">
            <span>{tr(lang, 'lifetime')}</span>
            <span className="text-[#ffe838] tabular-nums">{formatDuration(summary.lifetimeSec)}</span>
          </div>
          <div className="flex items-center justify-between bg-[#081533]/88 px-2.5 sm:px-3 py-1.5 rounded-lg">
            <span>{tr(lang, 'experience')}</span>
            <span className="text-[#ffe838] tabular-nums">{summary.xpEarned}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onRevive}
          disabled={!canAfford}
          className={`shrink-0 w-44 sm:w-48 h-10 sm:h-12 rounded-2xl flex items-center justify-center gap-2 font-display text-lg sm:text-2xl font-bold text-white wz-text-stroke cursor-pointer ${
            canAfford ? 'wz-btn-green' : 'wz-btn-gray opacity-70 cursor-not-allowed'
          }`}
        >
          <CoinIcon size={22} />
          <span className="tabular-nums">{REVIVE_COST}</span>
        </button>
        <span className="mt-1 text-[10px] sm:text-[11px] font-bold text-[#ffe875]/90">
          Rebirth reduces points by 40%–60%
        </span>

        <button
          type="button"
          onClick={onSkip}
          className="mt-2 sm:mt-3 py-1 px-3 text-xs sm:text-sm font-extrabold text-white/80 hover:text-white underline-offset-4 hover:underline cursor-pointer"
        >
          {tr(lang, 'noThanks')}
        </button>
      </div>
    </div>
  );
}

export function ResultModal({
  summary,
  lang,
  hasReplay,
  onWatchReplay,
  onRestart,
  onHome,
  onShare,
}: {
  summary: RunSummary;
  lang: string;
  hasReplay?: boolean;
  onWatchReplay?: () => void;
  onRestart: () => void;
  onHome: () => void;
  onShare: () => void;
}) {
  const showBonusBreakdown = summary.mode === 'treasure' || summary.mode === 'goldrush';

  return (
    <div
      role="dialog"
      aria-modal="true"
      onTouchStart={stopBubble}
      onTouchMove={stopBubble}
      onTouchEnd={stopBubble}
      onPointerDown={stopBubble}
      onWheel={stopBubble}
      className="absolute inset-0 z-50 bg-[#050d26]/86 touch-auto overflow-y-auto overscroll-contain wz-scroll p-3"
    >
      <div className="min-h-full w-full relative flex flex-col items-center justify-center text-center py-2">
        <div className="absolute top-1 right-1 sm:top-3 sm:right-3 z-10">
          <CloseOrangeButton onClick={onHome} />
        </div>

        {showBonusBreakdown ? (
          <div className="relative bg-gradient-to-b from-[#cc491f] to-[#9c2f0e] border-2 border-[#ff895c] px-14 py-1.5 rounded-md shadow-lg mb-3">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#ffe838] wz-text-stroke">
            {summary.isTimeUp ? tr(lang, 'result') : tr(lang, 'defeat')}
          </h2>
        </div>
      ) : (
        <>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#ffe838] wz-text-stroke">
            {tr(lang, 'result')}
          </h2>
          <div className="my-2">
            <TrophyIcon size={96} rank={summary.rank} className="drop-shadow-[0_0_24px_rgba(255,215,64,0.45)]" />
          </div>
        </>
      )}

      <div className="flex items-center gap-4 mb-3">
        {showBonusBreakdown && (
          <div className="flex items-center gap-2 bg-black/35 px-4 py-1.5 rounded-xl">
            <TrophyIcon size={28} />
            <span className="text-xl sm:text-2xl font-black tabular-nums">{summary.rank}</span>
          </div>
        )}
        <div className="flex items-center gap-2 bg-black/35 px-5 py-1.5 rounded-xl">
          <KettlebellIcon size={30} />
          <span className="text-2xl sm:text-3xl font-black tabular-nums">
            {summary.mass.toLocaleString()}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 w-full max-w-md text-xs sm:text-sm font-extrabold">
        <div className="flex items-center justify-between bg-[#081533]/85 px-3.5 py-2 rounded-lg">
          <span>{tr(lang, 'collected')}</span>
          <span className="flex items-center gap-1 text-[#ffe838] tabular-nums">
            <CoinIcon size={16} /> {summary.coinsCollected}
          </span>
        </div>
        <div className="flex items-center justify-between bg-[#081533]/85 px-3.5 py-2 rounded-lg">
          <span>{tr(lang, 'defeated')}</span>
          <span className="text-[#ffe838] tabular-nums">{summary.defeated}</span>
        </div>
        <div className="flex items-center justify-between bg-[#081533]/85 px-3.5 py-2 rounded-lg">
          <span>{tr(lang, 'lifetime')}</span>
          <span className="text-[#ffe838] tabular-nums">{formatDuration(summary.lifetimeSec)}</span>
        </div>
        <div className="flex items-center justify-between bg-[#081533]/85 px-3.5 py-2 rounded-lg">
          <span>{tr(lang, 'experience')}</span>
          <span className="text-[#ffe838] tabular-nums">{summary.xpEarned}</span>
        </div>
      </div>

      {showBonusBreakdown && (
        <div className="w-full max-w-sm mt-3 space-y-1 text-xs sm:text-sm font-extrabold">
          <div className="flex items-center justify-between px-3">
            <span className="text-white/90">Ranking Bonus:</span>
            <span className="flex items-center gap-1 text-[#ffe838] tabular-nums">
              <CoinIcon size={15} /> {summary.rankingBonus}
            </span>
          </div>
          <div className="flex items-center justify-between px-3">
            <span className="text-white/90">Time Bonus:</span>
            <span className="flex items-center gap-1 text-[#ffe838] tabular-nums">
              <CoinIcon size={15} /> {summary.timeBonus}
            </span>
          </div>
          <div className="flex items-center justify-between px-3">
            <span className="text-white/90">Kill Bonus:</span>
            <span className="flex items-center gap-1 text-[#ffe838] tabular-nums">
              <CoinIcon size={15} /> {summary.killBonus}
            </span>
          </div>
          <div className="flex items-center justify-between bg-black/35 rounded-md px-3 py-1.5 text-sm sm:text-base mt-1">
            <span className="text-[#ffe838]">Reward for bonuses:</span>
            <span className="flex items-center gap-1 text-[#ffe838] tabular-nums font-black">
              <CoinIcon size={18} /> {summary.totalBonusCoins}
            </span>
          </div>
        </div>
      )}

      <div className="flex items-center justify-center flex-wrap gap-2.5 sm:gap-3 mt-4 sm:mt-5">
        {!showBonusBreakdown && (
          <button
            type="button"
            onClick={onShare}
            aria-label="Share result"
            className="wz-btn-blue w-28 sm:w-36 h-11 sm:h-13 rounded-2xl flex items-center justify-center cursor-pointer border-2 border-[#b9dcff]"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round">
              <circle cx="18" cy="5" r="2.7" fill="#ffffff" />
              <circle cx="6" cy="12" r="2.7" fill="#ffffff" />
              <circle cx="18" cy="19" r="2.7" fill="#ffffff" />
              <line x1="8.6" y1="10.7" x2="15.4" y2="6.3" />
              <line x1="8.6" y1="13.3" x2="15.4" y2="17.7" />
            </svg>
          </button>
        )}
        {hasReplay && onWatchReplay && (
          <button
            type="button"
            onClick={onWatchReplay}
            className="wz-btn-orange px-4 sm:px-6 h-11 sm:h-13 rounded-2xl font-display text-base sm:text-xl font-bold text-white wz-text-stroke flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <span aria-hidden="true">🎬</span>
            <span>Watch Replay</span>
          </button>
        )}
        <button
          type="button"
          onClick={onRestart}
          className="wz-btn-green px-7 sm:px-10 h-11 sm:h-13 rounded-2xl font-display text-xl sm:text-2xl font-bold text-white wz-text-stroke flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer border-2 border-[#c2ffc9]"
        >
          {!showBonusBreakdown && (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <polyline points="21 3 21 9 15 9" />
            </svg>
          )}
          <span>{showBonusBreakdown ? tr(lang, 'take') : tr(lang, 'restart')}</span>
        </button>
      </div>
      </div>
    </div>
  );
}

export function PauseModal({
  onResume,
  onRestart,
  onHome,
  onSettings,
}: {
  onResume: () => void;
  onRestart: () => void;
  onHome: () => void;
  onSettings: () => void;
}) {
  return (
    <div className="absolute inset-0 z-50 bg-[#050d26]/78 flex items-center justify-center p-3">
      <div className="wz-diamond-bg border-[3px] border-[#8cbaff] rounded-2xl p-6 w-full max-w-xs flex flex-col items-center gap-3 shadow-2xl">
        <h2 className="font-display text-3xl font-bold text-[#ffe838] wz-text-stroke mb-1">Paused</h2>
        <button
          type="button"
          onClick={onResume}
          className="wz-btn-green w-full h-12 rounded-xl font-display text-xl font-bold text-white wz-text-stroke cursor-pointer"
        >
          Resume
        </button>
        <button
          type="button"
          onClick={onRestart}
          className="wz-btn-blue w-full h-11 rounded-xl font-extrabold text-base text-white wz-text-stroke cursor-pointer"
        >
          Restart
        </button>
        <button
          type="button"
          onClick={onSettings}
          className="wz-btn-blue w-full h-11 rounded-xl font-extrabold text-base text-white wz-text-stroke cursor-pointer"
        >
          Settings
        </button>
        <button
          type="button"
          onClick={onHome}
          className="wz-btn-red w-full h-11 rounded-xl font-extrabold text-base text-white wz-text-stroke cursor-pointer"
        >
          Main Menu
        </button>
      </div>
    </div>
  );
}
