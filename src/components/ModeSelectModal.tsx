import React from 'react';
import { GAME_MODES, tr } from '../game/data';
import type { GameModeId } from '../game/types';
import { AppleIcon, CloseOrangeButton } from './Icons';

interface ModeSelectModalProps {
  apples: number;
  lang: string;
  onSelectMode: (mode: GameModeId) => void;
  onClose: () => void;
}

function ModeHexBadge({ id }: { id: GameModeId }) {
  return (
    <div className="relative w-14 h-14 sm:w-20 sm:h-20 -mt-7 sm:-mt-10 flex items-center justify-center">
      <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-lg" aria-hidden="true">
        <polygon
          points="50,4 94,27 94,73 50,96 6,73 6,27"
          fill="#4b68db"
          stroke="#9ab4ff"
          strokeWidth="4"
        />
        <polygon points="50,11 87,31 87,69 50,89 13,69 13,31" fill="#3a52bd" />
      </svg>
      <span className="absolute text-2xl sm:text-3xl select-none" aria-hidden="true">
        {id === 'infinity'
          ? '🐍'
          : id === 'time'
            ? '🧨'
            : id === 'treasure'
              ? '🧰'
              : id === 'online'
                ? '🌐'
                : '⚡'}
      </span>
    </div>
  );
}

export function ModeSelectModal({ apples, lang, onSelectMode, onClose }: ModeSelectModalProps) {
  return (
    <div className="wz-modal-pop absolute inset-0 z-40 bg-[#070d29]/82 flex flex-col items-center justify-center p-2.5 sm:p-5">
      <div className="absolute top-2.5 right-2.5 sm:top-4 sm:right-4 z-10">
        <CloseOrangeButton onClick={onClose} />
      </div>

      <div className="w-full max-w-5xl overflow-x-auto wz-scroll py-8 px-2 flex items-center justify-start sm:justify-center">
        <div className="grid grid-cols-5 gap-2.5 sm:gap-3.5 w-full min-w-[660px]">
          {GAME_MODES.map((m) => {
            const needsApples = m.appleCost > 0 && apples < m.appleCost;
            return (
              <div
                key={m.id}
                className="relative flex flex-col items-center justify-between rounded-2xl px-2.5 pb-3 pt-1 text-center shadow-2xl min-h-[195px] sm:min-h-[260px]"
                style={{
                  background: m.cardBg,
                  border: `3px solid ${m.borderColor}`,
                }}
              >
                <div className="flex flex-col items-center">
                  <ModeHexBadge id={m.id} />
                  {m.badge && (
                    <span className="-mt-1.5 text-[11px] sm:text-sm font-black text-[#ffe838] wz-text-stroke-heavy tracking-wide">
                      {m.badge}
                    </span>
                  )}
                  <h2 className="mt-1 font-display text-sm sm:text-xl font-bold text-white wz-text-stroke leading-tight">
                    {m.title}
                  </h2>
                  <p className="mt-1 text-[10px] sm:text-xs font-bold text-white/90 leading-snug max-w-[150px]">
                    {m.subtitle}
                  </p>
                </div>

                <div className="w-full flex flex-col items-center gap-1.5 sm:gap-2 mt-2.5">
                  <div className="text-[10px] sm:text-xs font-extrabold text-white/90 tabular-nums bg-black/22 px-3 py-0.5 rounded-md">
                    {m.durationLabel}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectMode(m.id)}
                    className={`w-full h-9 sm:h-11 rounded-xl font-display text-sm sm:text-lg font-bold text-white wz-text-stroke flex items-center justify-center gap-1 cursor-pointer ${
                      needsApples ? 'wz-btn-gray' : 'wz-btn-green'
                    }`}
                  >
                    {m.appleCost > 0 ? (
                      <>
                        <AppleIcon size={18} />
                        <span className="tabular-nums">{m.appleCost}</span>
                      </>
                    ) : (
                      tr(lang, 'play')
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
