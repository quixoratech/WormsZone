import React, { useEffect, useState } from 'react';
import { formatDuration, POTION_INFO, tr } from '../game/data';
import type { PlayerSave } from '../game/types';
import { AppleIcon, CloseOrangeButton, CoinIcon, PotionBottleSvg } from './Icons';

interface ShopModalProps {
  save: PlayerSave;
  initialTab: 'offers' | 'energy' | 'coins' | 'powerups';
  onClose: () => void;
  onClaimFreeChest: () => void;
  onClaimFreeCoins: () => void;
  onClaimFreeApples: () => void;
  onBuyApplesWithCoins: (apples: number, cost: number) => void;
  onBuyPotion: (type: 'magnet' | 'speed' | 'zoom', qty: number) => void;
  onBuyBundle: () => void;
}

const FREE_CHEST_CD = 15 * 60 * 1000; // 15 min
const FREE_COINS_CD = 10 * 60 * 1000; // 10 min
const FREE_APPLES_CD = 10 * 60 * 1000; // 10 min

export function ShopModal({
  save,
  initialTab,
  onClose,
  onClaimFreeChest,
  onClaimFreeCoins,
  onClaimFreeApples,
  onBuyApplesWithCoins,
  onBuyPotion,
  onBuyBundle,
}: ShopModalProps) {
  const lang = save.settings.language;
  const [tab, setTab] = useState<'offers' | 'energy' | 'coins' | 'powerups'>(initialTab);
  const [qty, setQty] = useState({ magnet: 1, speed: 1, zoom: 1 });
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const chestLeft = Math.max(0, Math.ceil((save.lastFreeChestTime + FREE_CHEST_CD - now) / 1000));
  const coinsLeft = Math.max(0, Math.ceil((save.lastFreeCoinsTime + FREE_COINS_CD - now) / 1000));
  const applesLeft = Math.max(0, Math.ceil((save.lastFreeApplesTime + FREE_APPLES_CD - now) / 1000));

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-[#1b2c82]">
      <div className="wz-header-bg px-3 sm:px-6 pt-2.5 flex flex-col shrink-0">
        <div className="flex items-center justify-between gap-2 mb-2">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#ffe838] wz-text-stroke">
            {tr(lang, 'shop')}
          </h1>
          <div className="flex items-center gap-2">
            <div className="relative flex items-center bg-[#0a1438] border border-white/15 rounded-lg pl-7 pr-3 h-8">
              <AppleIcon size={26} className="absolute -left-2" />
              <span className="text-xs sm:text-sm font-black tabular-nums">
                {save.apples}/{save.maxApples}
              </span>
            </div>
            <div className="relative flex items-center bg-[#0a1438] border border-white/15 rounded-lg pl-7 pr-3 h-8 min-w-[82px] justify-end">
              <CoinIcon size={26} className="absolute -left-2" />
              <span className="text-xs sm:text-sm font-black tabular-nums">{save.coins.toLocaleString()}</span>
            </div>
            <CloseOrangeButton onClick={onClose} />
          </div>
        </div>

        <div className="flex items-end gap-1.5 overflow-x-auto">
          {[
            { id: 'offers' as const, icon: '🏷️', label: 'Special offers', ready: chestLeft === 0 },
            { id: 'energy' as const, icon: '🍎', label: 'Energy', ready: applesLeft === 0 },
            { id: 'coins' as const, icon: '🪙', label: 'Coins', ready: coinsLeft === 0 },
            { id: 'powerups' as const, icon: '🧪', label: 'Power-ups', ready: false },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`relative px-3.5 sm:px-5 h-9 sm:h-11 rounded-t-xl font-extrabold text-xs sm:text-sm flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                tab === t.id ? 'wz-tab-active' : 'wz-tab-inactive'
              }`}
            >
              <span aria-hidden="true">{t.icon}</span>
              {tab === t.id && <span>{t.label}</span>}
              {t.ready && (
                <span className="w-2.5 h-2.5 rounded-full bg-[#ff2e4c] border border-white shrink-0" />
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 bg-gradient-to-br from-[#6d42b8] via-[#533099] to-[#341c6b] border-t-4 border-[#5d98f2] p-4 sm:p-6 overflow-y-auto wz-scroll flex items-center justify-center">
        {tab === 'offers' && (
          <div className="grid grid-cols-3 gap-2.5 sm:gap-4 w-full max-w-3xl">
            <div className="rounded-2xl overflow-hidden border-3 border-[#ffe875] bg-gradient-to-b from-[#d96bff] to-[#9130c9] flex flex-col justify-between p-4 text-center shadow-xl">
              <div className="bg-[#ffe44d] text-[#c72828] font-black text-sm rounded-lg py-1 mb-3">
                Free chest
              </div>
              <div className="text-6xl my-3" aria-hidden="true">🧰</div>
              <p className="text-xs font-extrabold text-white/95 mb-3">
                +250 Coins &amp; +1 Random Potion
              </p>
              <button
                type="button"
                disabled={chestLeft > 0}
                onClick={onClaimFreeChest}
                className={`w-full h-11 rounded-xl font-black text-sm cursor-pointer ${
                  chestLeft === 0 ? 'wz-btn-green text-white' : 'wz-btn-gray text-white/90 cursor-not-allowed'
                }`}
              >
                {chestLeft === 0 ? 'Claim Free!' : formatDuration(chestLeft)}
              </button>
            </div>

            <div className="rounded-2xl overflow-hidden border-3 border-[#ffe875] bg-gradient-to-b from-[#ffab40] to-[#d46308] flex flex-col justify-between p-4 text-center shadow-xl">
              <div className="bg-[#ffe44d] text-[#a63d00] font-black text-sm rounded-lg py-1 mb-3">
                Potion Starter Bundle
              </div>
              <div className="flex items-center justify-center gap-1 my-2">
                <PotionBottleSvg type="magnet" size={46} />
                <PotionBottleSvg type="speed" size={46} />
                <PotionBottleSvg type="zoom" size={46} />
              </div>
              <p className="text-xs font-extrabold text-white/95 mb-3">
                +1 Magnet, +1 Speed, +1 Zoom
              </p>
              <button
                type="button"
                disabled={save.coins < 750}
                onClick={onBuyBundle}
                className={`w-full h-10 sm:h-11 rounded-xl font-black text-sm flex items-center justify-center gap-1.5 cursor-pointer ${
                  save.coins >= 750 ? 'wz-btn-green text-white' : 'wz-btn-gray text-white/80 cursor-not-allowed'
                }`}
              >
                <CoinIcon size={18} /> 750
              </button>
            </div>

            <div className="rounded-2xl overflow-hidden border-3 border-[#ffe875] bg-gradient-to-b from-[#45c46a] to-[#1a7a3a] flex flex-col justify-between p-4 text-center shadow-xl">
              <div className="bg-[#ffe44d] text-[#115928] font-black text-sm rounded-lg py-1 mb-3">
                100% Free Play
              </div>
              <div className="text-6xl my-3" aria-hidden="true">🏆</div>
              <p className="text-xs font-extrabold text-white/95 mb-3">
                Earn coins by hunting chests, completing arena missions, and unlocking achievements!
              </p>
              <button
                type="button"
                onClick={onClose}
                className="wz-btn-blue w-full h-11 rounded-xl font-black text-sm text-white cursor-pointer"
              >
                Back to Lobby
              </button>
            </div>
          </div>
        )}

        {tab === 'energy' && (
          <div className="grid grid-cols-3 gap-2.5 sm:gap-4 w-full max-w-3xl">
            <div className="rounded-2xl border-3 border-[#ffe875] bg-gradient-to-b from-[#ffb830] to-[#f07d0a] p-4 flex flex-col items-center justify-between text-center shadow-xl">
              <AppleIcon size={64} />
              <div className="text-2xl font-black my-2 wz-text-stroke">+10 Apples</div>
              <button
                type="button"
                disabled={applesLeft > 0}
                onClick={onClaimFreeApples}
                className={`w-full h-11 rounded-xl font-black text-sm cursor-pointer ${
                  applesLeft === 0 ? 'wz-btn-green text-white' : 'wz-btn-gray text-white/90 cursor-not-allowed'
                }`}
              >
                {applesLeft === 0 ? 'Free Refill' : formatDuration(applesLeft)}
              </button>
            </div>

            <div className="rounded-2xl border-3 border-[#ffe875] bg-gradient-to-b from-[#ffb830] to-[#f07d0a] p-4 flex flex-col items-center justify-between text-center shadow-xl">
              <AppleIcon size={64} />
              <div className="text-2xl font-black my-2 wz-text-stroke">+20 Apples</div>
              <button
                type="button"
                disabled={save.coins < 150}
                onClick={() => onBuyApplesWithCoins(20, 150)}
                className={`w-full h-11 rounded-xl font-black text-sm flex items-center justify-center gap-1.5 cursor-pointer ${
                  save.coins >= 150 ? 'wz-btn-green text-white' : 'wz-btn-gray text-white/80 cursor-not-allowed'
                }`}
              >
                <CoinIcon size={18} /> 150
              </button>
            </div>

            <div className="rounded-2xl border-3 border-[#ffe875] bg-gradient-to-b from-[#ffb830] to-[#f07d0a] p-4 flex flex-col items-center justify-between text-center shadow-xl">
              <AppleIcon size={64} />
              <div className="text-2xl font-black my-2 wz-text-stroke">+50 Apples</div>
              <button
                type="button"
                disabled={save.coins < 320}
                onClick={() => onBuyApplesWithCoins(50, 320)}
                className={`w-full h-11 rounded-xl font-black text-sm flex items-center justify-center gap-1.5 cursor-pointer ${
                  save.coins >= 320 ? 'wz-btn-green text-white' : 'wz-btn-gray text-white/80 cursor-not-allowed'
                }`}
              >
                <CoinIcon size={18} /> 320
              </button>
            </div>
          </div>
        )}

        {tab === 'coins' && (
          <div className="max-w-md w-full rounded-2xl border-3 border-[#ffe875] bg-gradient-to-b from-[#ffb830] to-[#e07000] p-6 text-center shadow-2xl">
            <CoinIcon size={82} className="mx-auto drop-shadow-lg" />
            <h2 className="font-display text-3xl font-bold text-white wz-text-stroke mt-2">
              +300 Free Coins
            </h2>
            <p className="text-xs sm:text-sm font-bold text-white/95 mt-1 mb-4">
              Claim bonus coins every 10 minutes, or play Treasure Hunter &amp; Gold Rush arenas!
            </p>
            <button
              type="button"
              disabled={coinsLeft > 0}
              onClick={onClaimFreeCoins}
              className={`w-full h-12 rounded-xl font-display text-xl font-bold cursor-pointer ${
                coinsLeft === 0 ? 'wz-btn-green text-white' : 'wz-btn-gray text-white/90 cursor-not-allowed'
              }`}
            >
              {coinsLeft === 0 ? 'Collect +300' : `Ready in ${formatDuration(coinsLeft)}`}
            </button>
          </div>
        )}

        {tab === 'powerups' && (
          <div className="grid grid-cols-3 gap-2.5 sm:gap-4 w-full max-w-3xl">
            {(['magnet', 'speed', 'zoom'] as const).map((type) => {
              const info = POTION_INFO[type];
              const count = qty[type];
              const total = info.shopPrice * count;
              const canAfford = save.coins >= total;
              return (
                <div
                  key={type}
                  className="rounded-2xl border-3 border-[#c9e6ff] bg-gradient-to-b from-[#82d4ff] to-[#4b7fe8] p-4 flex flex-col items-center justify-between text-center shadow-xl"
                >
                  <div className="w-full flex items-center justify-between text-xs font-extrabold text-white/95">
                    <span>{info.name}</span>
                    <span className="tabular-nums bg-black/25 px-2 py-0.5 rounded">
                      Owned: {save.inventory[type]}
                    </span>
                  </div>
                  <PotionBottleSvg type={type} size={76} />
                  <p className="text-[11px] font-bold text-white/90 mb-2">{info.shortDesc}</p>

                  {/* - 1 + Quantity Selector matching screenshot 20! */}
                  <div className="w-full flex items-center justify-between bg-black/25 rounded-lg p-1 mb-2.5">
                    <button
                      type="button"
                      onClick={() => setQty((q) => ({ ...q, [type]: Math.max(1, q[type] - 1) }))}
                      className="wz-btn-gray w-8 h-8 rounded-md font-black text-lg leading-none cursor-pointer"
                    >
                      −
                    </button>
                    <span className="text-base font-black tabular-nums">{count}</span>
                    <button
                      type="button"
                      onClick={() => setQty((q) => ({ ...q, [type]: Math.min(20, q[type] + 1) }))}
                      className="wz-btn-gray w-8 h-8 rounded-md font-black text-lg leading-none cursor-pointer"
                    >
                      +
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!canAfford}
                    onClick={() => onBuyPotion(type, count)}
                    className={`w-full h-10 rounded-xl font-black text-sm flex items-center justify-center gap-1.5 cursor-pointer ${
                      canAfford ? 'wz-btn-green text-white' : 'wz-btn-gray text-white/80 cursor-not-allowed'
                    }`}
                  >
                    <CoinIcon size={18} />
                    <span className="tabular-nums">{total.toLocaleString()}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
