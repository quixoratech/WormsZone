import React from 'react';
import {
  DAILY_MILESTONES,
  DAILY_QUEST_COUNT,
  ensureFreshDailyMissions,
  formatTimeUntilMidnight,
} from '../game/dailyMissions';
import type { PlayerSave } from '../game/types';
import { CloseOrangeButton, CoinIcon } from './Icons';

interface DailyMissionsModalProps {
  save: PlayerSave;
  onClaimMission: (missionId: string) => void;
  onClaimAllMissions: () => void;
  onClaimMilestone: (count: number, reward: number) => void;
  onClose: () => void;
}

const TIER_BADGE: Record<'easy' | 'medium' | 'hard', { label: string; cls: string }> = {
  easy: {
    label: 'EASY',
    cls: 'bg-[#1b5e38] text-[#9effc1] border-[#4ade80]/50',
  },
  medium: {
    label: 'MED',
    cls: 'bg-[#59400c] text-[#ffe57f] border-[#fbbf24]/55',
  },
  hard: {
    label: 'HARD',
    cls: 'bg-[#5c1630] text-[#ffa3c2] border-[#fb7185]/60',
  },
};

export function DailyMissionsModal({
  save,
  onClaimMission,
  onClaimAllMissions,
  onClaimMilestone,
  onClose,
}: DailyMissionsModalProps) {
  const daily = ensureFreshDailyMissions(save.dailyMissions);
  const completedCount = daily.missions.filter((m) => m.progress >= m.target).length;
  const claimedCount = daily.missions.filter((m) => m.claimed).length;
  const readyQuests = daily.missions.filter((m) => !m.claimed && m.progress >= m.target);
  const claimedMilestones = new Set(daily.claimedMilestones ?? []);
  if (daily.bonusClaimed) claimedMilestones.add(DAILY_QUEST_COUNT);
  const resetText = formatTimeUntilMidnight();

  return (
    <div className="wz-modal-pop absolute inset-0 z-50 flex flex-col bg-[#1b2c82] overflow-hidden">
      {/* Header */}
      <div className="wz-header-bg px-3 sm:px-6 py-2 flex items-center justify-between gap-2 border-b-4 border-[#6da5f7] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-xl sm:text-2xl leading-none" aria-hidden="true">📋</span>
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-2xl font-bold text-[#ffe838] wz-text-stroke leading-none truncate">
              Daily Quests
            </h1>
            <div className="mt-0.5 text-[10px] sm:text-xs font-extrabold text-white/80">
              {completedCount}/{DAILY_QUEST_COUNT} completed · Resets in{' '}
              <span className="text-[#7cf3ff] tabular-nums">{resetText}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {readyQuests.length > 1 && (
            <button
              type="button"
              onClick={onClaimAllMissions}
              className="wz-btn-green px-3 h-8 rounded-lg text-[11px] font-black text-white wz-text-stroke cursor-pointer whitespace-nowrap"
            >
              Claim All ({readyQuests.length})
            </button>
          )}
          <div className="relative flex items-center bg-[#0a1438] border border-white/15 rounded-lg pl-7 pr-3 h-8 min-w-[78px] justify-end">
            <CoinIcon size={26} className="absolute -left-2" />
            <span className="text-sm font-black tabular-nums">{save.coins.toLocaleString()}</span>
          </div>
          <CloseOrangeButton onClick={onClose} />
        </div>
      </div>

      {/* Main Landscape Body */}
      <div className="flex-1 wz-diamond-bg p-2.5 sm:p-4 flex flex-col gap-2.5 overflow-y-auto wz-scroll">
        {/* 8-Quest Compact Responsive Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 max-w-5xl w-full mx-auto">
          {daily.missions.map((m) => {
            const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
            const done = m.progress >= m.target;
            const unitSuffix = m.metric === 'survive' ? 's' : '';
            const badge = TIER_BADGE[m.tier ?? 'medium'];

            return (
              <div
                key={m.id}
                className={`relative rounded-2xl p-2.5 sm:p-3 flex flex-col justify-between items-center text-center border-2 shadow-md ${
                  m.claimed
                    ? 'bg-[#0c1d4f]/72 border-white/20 opacity-75'
                    : done
                      ? 'bg-gradient-to-b from-[#1e5c9e] to-[#0f3466] border-[#5eff42]'
                      : 'bg-gradient-to-b from-[#1c3d8c] to-[#0f2259] border-[#6da5f7]/65'
                }`}
              >
                <span
                  className={`absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md border text-[8px] font-black tracking-wider ${badge.cls}`}
                >
                  {badge.label}
                </span>

                <div className="flex flex-col items-center mt-0.5">
                  <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-black/25 border border-white/15 flex items-center justify-center text-xl sm:text-2xl mb-1">
                    {m.icon}
                  </div>
                  <div className="text-[11px] sm:text-xs font-black text-white wz-text-stroke leading-tight min-h-[28px] flex items-center">
                    {m.title}
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full my-1.5">
                  <div className="flex items-center justify-between text-[9px] sm:text-[10px] font-black text-white/90 tabular-nums mb-0.5">
                    <span>
                      {m.progress.toLocaleString()}
                      {unitSuffix}/{m.target.toLocaleString()}
                      {unitSuffix}
                    </span>
                    <span className={done ? 'text-[#6cff52]' : 'text-[#ffe838]'}>{pct}%</span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-[#071236] border border-white/20 overflow-hidden">
                    <div
                      className={`h-full ${
                        done
                          ? 'bg-gradient-to-r from-[#34d936] to-[#98ff4f]'
                          : 'bg-gradient-to-r from-[#f59e0b] to-[#ffe838]'
                      }`}
                      style={{ width: `${Math.max(done ? 100 : 4, pct)}%` }}
                    />
                  </div>
                </div>

                {/* Claim / Reward */}
                {m.claimed ? (
                  <div className="w-full h-7 sm:h-8 rounded-lg bg-[#163661] border border-[#5eff42]/45 flex items-center justify-center text-[11px] font-black text-[#7dff66]">
                    ✓ Claimed
                  </div>
                ) : done ? (
                  <button
                    type="button"
                    onClick={() => onClaimMission(m.id)}
                    className="wz-btn-green w-full h-7 sm:h-8 rounded-lg flex items-center justify-center gap-1 text-[11px] font-black text-white wz-text-stroke cursor-pointer"
                  >
                    <span>Claim</span>
                    <CoinIcon size={13} />
                    <span className="tabular-nums">{m.reward}</span>
                  </button>
                ) : (
                  <div className="w-full h-7 sm:h-8 rounded-lg bg-black/30 border border-white/15 flex items-center justify-center gap-1 text-[11px] font-black text-[#ffe838]">
                    <CoinIcon size={13} />
                    <span className="tabular-nums">+{m.reward}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* 3-Tier Daily Milestone Bonus Bar */}
        <div className="max-w-5xl w-full mx-auto rounded-2xl bg-[#0b1847]/92 border-2 border-[#f5a614]/80 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0 shadow-xl">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xl leading-none" aria-hidden="true">🏆</span>
            <div className="min-w-0">
              <div className="text-xs font-black text-[#ffe838] wz-text-stroke">
                Milestone Chests ({claimedCount}/{DAILY_QUEST_COUNT} claimed)
              </div>
              <div className="text-[10px] font-bold text-white/75">
                Claim quests to unlock bonus chests at 3, 6 &amp; 8!
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {DAILY_MILESTONES.map((ms) => {
              const isClaimed = claimedMilestones.has(ms.count);
              const canClaim = claimedCount >= ms.count && !isClaimed;
              return (
                <button
                  key={ms.count}
                  type="button"
                  disabled={!canClaim}
                  onClick={() => onClaimMilestone(ms.count, ms.reward)}
                  className={`px-2.5 sm:px-3 h-8 rounded-xl flex items-center gap-1 text-[10px] sm:text-xs font-black shrink-0 ${
                    isClaimed
                      ? 'bg-[#163661] border border-[#5eff42]/45 text-[#7dff66] cursor-default'
                      : canClaim
                        ? 'wz-btn-orange text-white wz-text-stroke cursor-pointer'
                        : 'bg-[#081236] border border-white/15 text-white/65 cursor-not-allowed'
                  }`}
                >
                  <span>{ms.label}:</span>
                  {isClaimed ? (
                    <span>✓</span>
                  ) : (
                    <>
                      <CoinIcon size={13} />
                      <span className="tabular-nums text-[#ffe838]">+{ms.reward}</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
