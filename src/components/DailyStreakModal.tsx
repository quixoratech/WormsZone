import React, { useState } from 'react';
import { getDailyStreakStatus, STREAK_REWARDS } from '../game/dailyStreak';
import type { PlayerSave } from '../game/types';
import { CloseOrangeButton, CoinIcon } from './Icons';

interface DailyStreakModalProps {
  save: PlayerSave;
  onClaim: () => void;
  onClose: () => void;
}

export function DailyStreakModal({ save, onClaim, onClose }: DailyStreakModalProps) {
  const [justClaimed, setJustClaimed] = useState(false);
  const status = getDailyStreakStatus(save.dailyStreak);

  const handleClaim = () => {
    if (!status.canClaim) return;
    setJustClaimed(true);
    onClaim();
    window.setTimeout(() => setJustClaimed(false), 600);
  };

  return (
    <div className="wz-modal-pop absolute inset-0 z-50 flex flex-col bg-[#1b2c82] overflow-hidden">
      {/* Header */}
      <div className="wz-header-bg px-3 sm:px-6 py-2 flex items-center justify-between gap-2 border-b-4 border-[#f5a614] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-2xl leading-none wz-streak-fire" aria-hidden="true">🔥</span>
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-2xl font-bold text-[#ffe838] wz-text-stroke leading-none truncate">
              Daily Login Streak
            </h1>
            <div className="mt-0.5 text-[10px] sm:text-xs font-extrabold text-white/85 flex items-center gap-2">
              <span className="text-[#ffd84d] tabular-nums">
                Current: {status.activeStreak} {status.activeStreak === 1 ? 'day' : 'days'}
              </span>
              <span className="text-white/50">•</span>
              <span className="text-[#7cf3ff] tabular-nums">Best: {status.bestStreak}d</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="relative flex items-center bg-[#0a1438] border border-white/15 rounded-lg pl-7 pr-3 h-8 min-w-[82px] justify-end">
            <CoinIcon size={26} className="absolute -left-2" />
            <span className="text-sm font-black tabular-nums">{save.coins.toLocaleString()}</span>
          </div>
          <CloseOrangeButton onClick={onClose} />
        </div>
      </div>

      {/* Landscape 7-day escalating grid */}
      <div className="flex-1 wz-diamond-bg p-3 sm:p-5 flex flex-col justify-between gap-3 overflow-y-auto wz-scroll">
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5 max-w-5xl w-full mx-auto flex-1 items-stretch">
          {STREAK_REWARDS.map((reward, idx) => {
            const isGrand = idx === 6;
            const isPastClaimed = idx < status.cycleDaysClaimed;
            const isCurrentReady = status.canClaim && idx === status.daySlotIndex;
            const isClaimedTodayCard = status.claimedToday && idx === status.daySlotIndex;

            return (
              <div
                key={idx}
                style={{ animationDelay: `${idx * 35}ms` }}
                className={`wz-card-enter relative rounded-2xl p-1.5 sm:p-2.5 flex flex-col items-center justify-between text-center border-2 shadow-lg ${
                  isCurrentReady
                    ? 'bg-gradient-to-b from-[#ff9f1c] via-[#d96b00] to-[#9c3f00] border-[#fff29c] ring-2 ring-[#ffe838] shadow-[0_0_20px_rgba(255,216,77,0.48)]'
                    : isGrand
                      ? 'bg-gradient-to-b from-[#7c3aed] to-[#3b0764] border-[#f5d0fe]'
                      : isPastClaimed
                        ? 'bg-[#0e2559]/80 border-[#4dff52]/65'
                        : 'bg-gradient-to-b from-[#1c3d8c] to-[#0f2259] border-[#6da5f7]/55 opacity-85'
                } ${justClaimed && isClaimedTodayCard ? 'wz-upgrade-pop' : ''}`}
              >
                <div
                  className={`text-[9px] sm:text-[11px] font-black uppercase tracking-wide ${
                    isCurrentReady
                      ? 'text-[#fff7bd]'
                      : isGrand
                        ? 'text-[#f5d0fe]'
                        : 'text-white/85'
                  }`}
                >
                  Day {idx + 1}
                </div>

                <div className="flex flex-col items-center justify-center my-1">
                  {isGrand ? (
                    <span className="text-2xl sm:text-3xl leading-none drop-shadow" aria-hidden="true">
                      👑
                    </span>
                  ) : (
                    <CoinIcon size={isCurrentReady ? 34 : 28} className="drop-shadow" />
                  )}
                  <span
                    className={`mt-1 text-[11px] sm:text-sm font-black tabular-nums wz-text-stroke ${
                      isGrand ? 'text-[#ffe838]' : 'text-white'
                    }`}
                  >
                    +{reward.toLocaleString()}
                  </span>
                </div>

                <div className="w-full">
                  {isPastClaimed ? (
                    <span className="inline-flex items-center justify-center w-full py-0.5 rounded-md bg-[#14532d]/85 border border-[#4dff52]/60 text-[9px] sm:text-[10px] font-black text-[#86efac]">
                      ✓ Done
                    </span>
                  ) : isCurrentReady ? (
                    <span className="inline-flex items-center justify-center w-full py-0.5 rounded-md bg-[#16a34a] border border-[#dcfce7] text-[9px] sm:text-[10px] font-black text-white wz-pulse-glow">
                      TODAY!
                    </span>
                  ) : (
                    <span className="inline-flex items-center justify-center w-full py-0.5 rounded-md bg-black/25 text-[9px] font-bold text-white/55">
                      Locked
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Claim Bar */}
        <div className="max-w-5xl w-full mx-auto rounded-2xl bg-[#0b1847]/92 border-2 border-[#f5a614]/80 px-4 py-2.5 flex items-center justify-between gap-3 shrink-0 shadow-xl">
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-black text-[#ffe838] wz-text-stroke truncate">
              {status.canClaim
                ? `Day ${status.daySlotIndex + 1} Bonus Ready (+${status.todayReward.toLocaleString()} coins!)`
                : `Streak safe at ${status.activeStreak} ${status.activeStreak === 1 ? 'day' : 'days'}! Come back tomorrow!`}
            </div>
            <div className="text-[10px] sm:text-xs font-bold text-white/75 truncate">
              Log in every consecutive day to climb up to the +1,200 coin Day 7 jackpot.
            </div>
          </div>

          {status.canClaim ? (
            <button
              type="button"
              onClick={handleClaim}
              className="wz-btn-green wz-shimmer px-5 sm:px-7 h-10 rounded-xl font-display text-sm sm:text-base font-bold text-white wz-text-stroke flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <CoinIcon size={18} />
              <span>Claim +{status.todayReward.toLocaleString()}</span>
            </button>
          ) : (
            <div className="px-4 h-10 rounded-xl bg-[#163661] border border-[#5eff42]/50 flex items-center justify-center text-xs font-black text-[#86efac] shrink-0">
              ✓ Claimed Today
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
