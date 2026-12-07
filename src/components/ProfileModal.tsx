import React, { useMemo, useState } from 'react';
import { ACHIEVEMENTS, formatDuration, getSkinById, tr, WORM_SKINS } from '../game/data';
import { xpForNextLevel } from '../game/storage';
import type { PlayerSave } from '../game/types';
import { CloseOrangeButton, CoinIcon, KettlebellIcon, WormPreviewCanvas } from './Icons';

interface ProfileModalProps {
  save: PlayerSave;
  onClose: () => void;
  onUpdateNickname: (name: string) => void;
  onClaimAchievement: (id: string) => void;
  onClaimAllAchievements: () => void;
  onResetSave: () => void;
  onShare: () => void;
}

type AchFilter = 'all' | 'ready' | 'bronze' | 'silver' | 'gold' | 'claimed';

const PAGE_SIZE = 24;

export function ProfileModal({
  save,
  onClose,
  onUpdateNickname,
  onClaimAchievement,
  onClaimAllAchievements,
  onResetSave,
  onShare,
}: ProfileModalProps) {
  const lang = save.settings.language;
  const [tab, setTab] = useState<'dossier' | 'achievements'>('dossier');
  const [nameInput, setNameInput] = useState(save.nickname);
  const [confirmReset, setConfirmReset] = useState(false);

  const [achFilter, setAchFilter] = useState<AchFilter>('all');
  const [achCategory, setAchCategory] = useState<string>('ALL');
  const [page, setPage] = useState(0);

  const skin = getSkinById(save.selectedSkinId);
  const xpNeeded = xpForNextLevel(save.level);
  const xpPct = Math.min(100, Math.round((save.xp / xpNeeded) * 100));

  const claimedSet = useMemo(
    () => new Set(save.claimedAchievements),
    [save.claimedAchievements]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const a of ACHIEVEMENTS) {
      if (a.category) set.add(a.category);
    }
    return ['ALL', ...Array.from(set)];
  }, []);

  const summary = useMemo(() => {
    let bDone = 0;
    let bTot = 0;
    let sDone = 0;
    let sTot = 0;
    let gDone = 0;
    let gTot = 0;
    let readyCount = 0;
    let readyCoins = 0;

    for (const a of ACHIEVEMENTS) {
      const isClaimed = claimedSet.has(a.id);
      if (a.tier === 'bronze') {
        bTot++;
        if (isClaimed) bDone++;
      } else if (a.tier === 'silver') {
        sTot++;
        if (isClaimed) sDone++;
      } else {
        gTot++;
        if (isClaimed) gDone++;
      }
      if (!isClaimed && a.getValue(save) >= a.target) {
        readyCount++;
        readyCoins += a.reward;
      }
    }
    return {
      bronze: { done: bDone, total: bTot },
      silver: { done: sDone, total: sTot },
      gold: { done: gDone, total: gTot },
      totalDone: bDone + sDone + gDone,
      readyCount,
      readyCoins,
    };
  }, [save, claimedSet]);

  const filteredAchievements = useMemo(() => {
    const list = ACHIEVEMENTS.filter((a) => {
      if (achCategory !== 'ALL' && a.category !== achCategory) return false;
      const isClaimed = claimedSet.has(a.id);
      const isReady = !isClaimed && a.getValue(save) >= a.target;
      switch (achFilter) {
        case 'ready':
          return isReady;
        case 'bronze':
          return a.tier === 'bronze';
        case 'silver':
          return a.tier === 'silver';
        case 'gold':
          return a.tier === 'gold';
        case 'claimed':
          return isClaimed;
        default:
          return true;
      }
    });

    // Always bubble ready-to-claim achievements to the top in 'all' view
    if (achFilter === 'all') {
      list.sort((a, b) => {
        const aClaimed = claimedSet.has(a.id);
        const bClaimed = claimedSet.has(b.id);
        const aReady = !aClaimed && a.getValue(save) >= a.target ? 0 : aClaimed ? 2 : 1;
        const bReady = !bClaimed && b.getValue(save) >= b.target ? 0 : bClaimed ? 2 : 1;
        return aReady - bReady;
      });
    }
    return list;
  }, [save, claimedSet, achFilter, achCategory]);

  const totalPages = Math.max(1, Math.ceil(filteredAchievements.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = filteredAchievements.slice(
    safePage * PAGE_SIZE,
    safePage * PAGE_SIZE + PAGE_SIZE
  );

  const statCards = [
    { label: 'Best Score', value: save.stats.bestScore.toLocaleString(), icon: <KettlebellIcon size={44} /> },
    { label: 'Best Survival Time', value: formatDuration(save.stats.bestSurvivalSec), icon: <span className="text-4xl">⏰</span> },
    { label: 'Worms defeated', value: save.stats.wormsDefeated.toLocaleString(), icon: <span className="text-4xl">💀</span> },
    { label: 'Games Played', value: save.stats.gamesPlayed.toLocaleString(), icon: <span className="text-4xl">🎮</span> },
    { label: 'Total Play Time', value: formatDuration(save.stats.totalPlaySec), icon: <span className="text-4xl">⏳</span> },
    { label: 'Worms collected', value: `${save.ownedSkinIds.length}/${WORM_SKINS.length}`, icon: <span className="text-3xl">🃏</span> },
  ];

  return (
    <div className="wz-modal-pop absolute inset-0 z-40 flex flex-col bg-[#1b2c82]">
      <div className="wz-header-bg px-3 sm:px-6 pt-2 flex flex-col shrink-0">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <h1 className="font-display text-xl sm:text-3xl font-bold text-[#ffe838] wz-text-stroke">
            {tr(lang, 'profile')}
          </h1>
          <div className="flex items-center gap-2">
            <div className="relative flex items-center bg-[#0a1438] border border-white/15 rounded-lg pl-7 pr-3 h-8 min-w-[82px] justify-end">
              <CoinIcon size={26} className="absolute -left-2" />
              <span className="text-sm font-black tabular-nums">{save.coins.toLocaleString()}</span>
            </div>
            <CloseOrangeButton onClick={onClose} />
          </div>
        </div>

        <div className="flex items-end gap-1.5">
          {[
            { id: 'dossier' as const, icon: '🙂', label: tr(lang, 'dossier'), badge: 0 },
            {
              id: 'achievements' as const,
              icon: '🏆',
              label: `${tr(lang, 'achievements')} (${summary.totalDone}/${ACHIEVEMENTS.length})`,
              badge: summary.readyCount,
            },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`relative px-4 sm:px-6 h-9 sm:h-11 rounded-t-xl font-extrabold text-xs sm:text-sm flex items-center gap-2 cursor-pointer ${
                tab === t.id ? 'wz-tab-active' : 'wz-tab-inactive'
              }`}
            >
              <span aria-hidden="true">{t.icon}</span>
              <span>{t.label}</span>
              {t.badge > 0 && (
                <span className="px-1.5 h-4 rounded-full bg-[#35ff42] text-[#05290d] text-[9px] font-black flex items-center justify-center tabular-nums">
                  {t.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 wz-diamond-bg border-t-4 border-[#5d98f2] p-2.5 sm:p-4 overflow-y-auto wz-scroll">
        {tab === 'dossier' && (
          <div className="max-w-4xl mx-auto flex flex-row gap-4 sm:gap-6 items-start">
            {/* Left Identity Panel */}
            <div className="w-56 sm:w-68 flex flex-col gap-2.5 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-20 h-20 rounded-2xl bg-gradient-to-b from-[#f5a21d] to-[#b86707] border-3 border-[#ffd86b] flex items-center justify-center shrink-0">
                  <WormPreviewCanvas
                    skin={skin}
                    custom={save.customAppearance}
                    mode="face"
                    width={64}
                    height={64}
                  />
                </div>
                <div className="flex-1">
                  <div className="text-xs font-extrabold text-white/80 mb-1 tabular-nums">
                    XP {save.xp} / {xpNeeded}
                  </div>
                  <div className="h-4 rounded-full bg-[#0d1742] border-2 border-[#f2be42] overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#3ee040] to-[#98ff4f]"
                      style={{ width: `${Math.max(4, xpPct)}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 bg-[#163682]/80 border border-white/20 rounded-xl px-3 py-2">
                <span aria-hidden="true">🌐</span>
                <input
                  type="text"
                  maxLength={18}
                  value={nameInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNameInput(val);
                    if (val.trim().length > 0) onUpdateNickname(val.trim());
                  }}
                  onBlur={() => {
                    const clean = nameInput.trim() || 'Player';
                    setNameInput(clean);
                    onUpdateNickname(clean);
                  }}
                  aria-label="Player nickname"
                  className="bg-transparent text-white font-extrabold text-xs sm:text-sm w-full outline-none"
                />
              </div>

              <div className="flex items-center justify-between bg-[#163682]/80 border border-white/20 rounded-xl px-3 py-2 text-sm font-extrabold">
                <span className="w-7 h-7 rounded-lg bg-[#d96b43] border border-[#ffd0b8] flex items-center justify-center text-xs font-black tabular-nums">
                  {save.level}
                </span>
                <span>Your level</span>
              </div>

              <div className="flex items-center gap-2.5 mt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (confirmReset) {
                      onResetSave();
                      setConfirmReset(false);
                    } else {
                      setConfirmReset(true);
                    }
                  }}
                  className="wz-btn-red flex-1 h-11 rounded-xl font-extrabold text-xs sm:text-sm cursor-pointer"
                >
                  {confirmReset ? 'Tap again to reset' : 'Reset Progress'}
                </button>
                <button
                  type="button"
                  onClick={onShare}
                  aria-label="Share profile"
                  className="wz-btn-blue flex-1 h-11 rounded-xl font-extrabold text-xs sm:text-sm cursor-pointer"
                >
                  Share
                </button>
              </div>
            </div>

            {/* Right 6 Sky-Blue Stat Cards */}
            <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 gap-3 w-full">
              {statCards.map((c) => (
                <div
                  key={c.label}
                  className="rounded-2xl border-2 border-[#d1ecff] bg-gradient-to-b from-[#9edbff] via-[#6cb5ff] to-[#4f8df5] p-3 flex flex-col items-center justify-between min-h-[118px] shadow-md"
                >
                  <span className="text-xs font-extrabold text-[#ffe838] wz-text-stroke text-center leading-tight">
                    {c.label}
                  </span>
                  <div className="my-1">{c.icon}</div>
                  <span className="self-end text-sm sm:text-base font-black text-white wz-text-stroke tabular-nums">
                    {c.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'achievements' && (
          <div className="max-w-6xl mx-auto flex flex-col gap-2.5">
            {/* Compact Top Podium + Filters + Claim All Strip */}
            <div className="rounded-2xl bg-[#0e2058]/90 border-2 border-[#6ba6ff]/60 p-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] font-black tabular-nums">
                <span className="px-2 py-1 rounded-lg bg-[#d99329]/25 border border-[#ffe08a]/50 text-[#ffe08a]">
                  🥉 {summary.bronze.done}/{summary.bronze.total}
                </span>
                <span className="px-2 py-1 rounded-lg bg-[#98bede]/25 border border-white/40 text-[#e8f6ff]">
                  🥈 {summary.silver.done}/{summary.silver.total}
                </span>
                <span className="px-2 py-1 rounded-lg bg-[#f5a600]/25 border border-[#fff176]/60 text-[#fff176]">
                  🥇 {summary.gold.done}/{summary.gold.total}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${ACHIEVEMENTS.length})` },
                    { id: 'ready', label: `Ready (${summary.readyCount})` },
                    { id: 'bronze', label: 'Bronze' },
                    { id: 'silver', label: 'Silver' },
                    { id: 'gold', label: 'Gold' },
                    { id: 'claimed', label: 'Claimed' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setAchFilter(f.id);
                      setPage(0);
                    }}
                    className={`px-2.5 h-7 rounded-lg text-[10px] sm:text-[11px] font-black cursor-pointer ${
                      achFilter === f.id
                        ? 'bg-[#ffe838] text-[#111d4a]'
                        : 'bg-[#1a337a] text-white/85 border border-white/15'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}

                <select
                  value={achCategory}
                  onChange={(e) => {
                    setAchCategory(e.target.value);
                    setPage(0);
                  }}
                  aria-label="Filter achievement category"
                  className="h-7 px-2 rounded-lg bg-[#09153c] border border-[#6ba6ff]/50 text-[10px] sm:text-[11px] font-black text-white outline-none cursor-pointer"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat === 'ALL' ? 'All Categories' : cat}
                    </option>
                  ))}
                </select>

                {summary.readyCount > 0 && (
                  <button
                    type="button"
                    onClick={onClaimAllAchievements}
                    className="wz-btn-green px-3 h-7 rounded-lg text-[10px] sm:text-[11px] font-black text-white flex items-center gap-1 cursor-pointer"
                  >
                    <span>Claim All</span>
                    <CoinIcon size={12} />
                    <span className="tabular-nums">+{summary.readyCoins.toLocaleString()}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Paginated Cards (max 24 in DOM at a time for zero phone lag!) */}
            {pageItems.length === 0 ? (
              <div className="rounded-2xl bg-[#0e2058]/70 border border-white/15 p-8 text-center text-sm font-extrabold text-white/75">
                No achievements match this filter yet — keep slithering!
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-2.5">
                {pageItems.map((a) => {
                  const rawVal = a.getValue(save);
                  const val = Math.min(a.target, rawVal);
                  const claimed = claimedSet.has(a.id);
                  const ready = rawVal >= a.target && !claimed;
                  const pct = Math.min(100, (val / a.target) * 100);
                  const bg =
                    a.tier === 'gold'
                      ? 'from-[#b537d6] to-[#3478e5]'
                      : a.tier === 'silver'
                        ? 'from-[#6d4de8] to-[#228be6]'
                        : 'from-[#3b7de3] to-[#1e469e]';
                  return (
                    <div
                      key={a.id}
                      className={`rounded-xl border-2 p-2.5 flex flex-col justify-between bg-gradient-to-b ${bg} ${
                        ready
                          ? 'border-[#5eff42] ring-1 ring-[#5eff42]'
                          : claimed
                            ? 'border-white/25 opacity-80'
                            : 'border-[#ffe875]/65'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <div className="min-w-0">
                          <div className="text-[11px] font-black text-[#ffe838] wz-text-stroke truncate">
                            {a.title}
                          </div>
                          <div className="text-[10px] font-bold text-white/90 leading-snug mt-0.5">
                            {a.description}
                          </div>
                        </div>
                        <span className="text-xl shrink-0 leading-none" aria-hidden="true">
                          {claimed ? '🏆' : a.tier === 'gold' ? '🥇' : a.tier === 'silver' ? '🥈' : '🥉'}
                        </span>
                      </div>

                      <div className="mt-2">
                        {ready ? (
                          <button
                            type="button"
                            onClick={() => onClaimAchievement(a.id)}
                            className="wz-btn-green w-full h-7 rounded-lg text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer"
                          >
                            Claim <CoinIcon size={13} /> {a.reward}
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <div className="relative flex-1 h-5 bg-[#0a1840]/85 rounded-md overflow-hidden border border-white/20">
                              <div
                                className="h-full bg-[#38e02f]"
                                style={{ width: `${pct}%` }}
                              />
                              <span className="absolute inset-0 flex items-center justify-center text-[9px] font-black tabular-nums">
                                {claimed
                                  ? '✓ Claimed'
                                  : `${val.toLocaleString()}/${a.target.toLocaleString()}`}
                              </span>
                            </div>
                            <span className="flex items-center gap-0.5 text-[10px] font-black text-[#ffe838] tabular-nums shrink-0">
                              <CoinIcon size={12} /> {a.reward}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Pagination Footer */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 py-1">
                <button
                  type="button"
                  disabled={safePage === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="wz-btn-blue px-3 h-8 rounded-lg text-xs font-black text-white cursor-pointer disabled:opacity-45"
                >
                  ◀ Prev
                </button>
                <span className="text-xs font-black text-white tabular-nums px-2">
                  Page {safePage + 1} / {totalPages} · {filteredAchievements.length} shown
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages - 1}
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  className="wz-btn-blue px-3 h-8 rounded-lg text-xs font-black text-white cursor-pointer disabled:opacity-45"
                >
                  Next ▶
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
