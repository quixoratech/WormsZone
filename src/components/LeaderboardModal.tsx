import React from 'react';
import { getSkinById, GLOBAL_TOP_PLAYERS, tr } from '../game/data';
import type { PlayerSave } from '../game/types';
import { CloseOrangeButton, KettlebellIcon, WormPreviewCanvas } from './Icons';

interface LeaderboardModalProps {
  save: PlayerSave;
  onClose: () => void;
}

export function LeaderboardModal({ save, onClose }: LeaderboardModalProps) {
  const lang = save.settings.language;

  const rows = [
    ...GLOBAL_TOP_PLAYERS.map((p) => ({ ...p, isPlayer: false })),
    {
      name: save.nickname,
      level: save.level,
      flag: '⭐',
      skinId: save.selectedSkinId,
      score: save.stats.bestScore,
      isPlayer: true,
    },
  ].sort((a, b) => b.score - a.score);

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-[#1b2c82]">
      <div className="wz-header-bg px-3 sm:px-6 pt-2 flex flex-col shrink-0">
        <div className="flex items-center justify-between mb-1.5">
          <h1 className="font-display text-xl sm:text-3xl font-bold text-[#ffe838] wz-text-stroke">
            {tr(lang, 'topPlayers')}
          </h1>
          <CloseOrangeButton onClick={onClose} />
        </div>
        <div className="flex items-end">
          <div className="wz-tab-active px-4 h-9 rounded-t-xl font-extrabold text-xs sm:text-sm flex items-center gap-2">
            <span>🐍</span> Infinity
          </div>
        </div>
      </div>

      <div className="flex-1 wz-diamond-bg border-t-4 border-[#5d98f2] p-2.5 sm:p-4 overflow-y-auto wz-scroll">
        <div className="max-w-3xl mx-auto space-y-1.5">
          {rows.map((row, idx) => {
            const rank = idx + 1;
            const skin = getSkinById(row.skinId);
            return (
              <div
                key={`${row.name}_${idx}`}
                className={`flex items-center justify-between gap-2 sm:gap-3 px-2.5 sm:px-4 py-1.5 rounded-xl border ${
                  row.isPlayer
                    ? 'bg-[#1a4ab8] border-[#ffe838] ring-2 ring-[#ffe838]/60'
                    : 'bg-[#18388a]/85 border-white/15'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 text-center font-display text-base font-bold text-[#ffe838] tabular-nums shrink-0">
                    {rank === 1 ? '🏆' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : rank}
                  </span>
                  <span className="w-7 h-6 rounded-md bg-gradient-to-b from-[#a855f7] to-[#6d28d9] border border-[#ffe885] text-[10px] font-black flex items-center justify-center tabular-nums shrink-0">
                    {row.level}
                  </span>
                  <span className="text-base shrink-0" aria-hidden="true">{row.flag}</span>
                  <span
                    className={`font-extrabold text-xs sm:text-sm truncate max-w-[100px] sm:max-w-[165px] ${
                      row.isPlayer ? 'text-[#ffe838]' : 'text-white'
                    }`}
                  >
                    {row.name}
                  </span>
                </div>

                {/* Live-drawn mini worm strip preview (matches screenshot 25!) */}
                <div className="flex items-center justify-center shrink-0">
                  <WormPreviewCanvas
                    skin={skin}
                    custom={row.isPlayer ? save.customAppearance : undefined}
                    mode="strip"
                    width={110}
                    height={28}
                  />
                </div>

                <div className="flex items-center gap-1.5 font-black text-sm sm:text-base tabular-nums shrink-0">
                  <span>{row.score.toLocaleString()}</span>
                  <KettlebellIcon size={18} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
