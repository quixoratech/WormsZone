import React, { useMemo, useState } from 'react';
import { ACHIEVEMENTS, formatDuration, getSkinById, tr, WORM_SKINS } from '../game/data';
import { xpForNextLevel } from '../game/storage';
import type { PlayerSave } from '../game/types';
import { CloseOrangeButton, CoinIcon, KettlebellIcon, WormPreviewCanvas } from './Icons';

type AvatarFrameId = NonNullable<PlayerSave['avatarFrame']>;

interface ProfilePatch {
  nickname?: string;
  countryFlag?: string;
  playerBio?: string;
  avatarFrame?: AvatarFrameId;
}

interface ProfileModalProps {
  save: PlayerSave;
  onClose: () => void;
  onUpdateNickname: (name: string) => void;
  onUpdateProfile?: (patch: ProfilePatch) => void;
  onClaimAchievement: (id: string) => void;
  onClaimAllAchievements: () => void;
  onResetSave: () => void;
  onShare: () => void;
}

type AchFilter = 'all' | 'ready' | 'bronze' | 'silver' | 'gold' | 'claimed';

const PAGE_SIZE = 24;

const COUNTRY_FLAGS = [
  '🌐', '🇧🇩', '🇮🇳', '🇺🇸', '🇬🇧', '🇧🇷',
  '🇮🇩', '🇷🇺', '🇻🇳', '🇵🇰', '🇹🇷', '🇯🇵',
  '🇰🇷', '🇩🇪', '🇫🇷', '🇪🇸', '🇨🇦', '🇦🇺',
  '🇸🇦', '🇦🇪', '🇵🇭', '🇹🇭', '🇺🇦', '🇵🇱',
];

const AVATAR_FRAMES: Array<{ id: AvatarFrameId; label: string; cls: string }> = [
  { id: 'gold', label: 'Gold', cls: 'from-[#f5a21d] to-[#b86707] border-[#ffd86b]' },
  { id: 'emerald', label: 'Emerald', cls: 'from-[#20d46c] to-[#0a6b35] border-[#96ffbf]' },
  { id: 'cyber', label: 'Cyber', cls: 'from-[#22d3ee] to-[#1d4ed8] border-[#a5f3fc]' },
  { id: 'royal', label: 'Royal', cls: 'from-[#a855f7] to-[#4c1d95] border-[#e9d5ff]' },
  { id: 'crimson', label: 'Crimson', cls: 'from-[#f43f5e] to-[#881337] border-[#fecdd3]' },
  { id: 'rainbow', label: 'Prism', cls: 'from-[#ff5f6d] via-[#ffc371] to-[#24c6dc] border-white' },
];

export function ProfileModal({
  save,
  onClose,
  onUpdateNickname,
  onUpdateProfile,
  onClaimAchievement,
  onClaimAllAchievements,
  onResetSave,
  onShare,
}: ProfileModalProps) {
  const lang = save.settings.language;
  const [tab, setTab] = useState<'dossier' | 'achievements'>('dossier');
  const [nameInput, setNameInput] = useState(save.nickname);
  const [editingInfo, setEditingInfo] = useState(false);
  const [draftName, setDraftName] = useState(save.nickname);
  const [draftFlag, setDraftFlag] = useState(save.countryFlag || '🌐');
  const [draftBio, setDraftBio] = useState(save.playerBio || 'Arena Challenger');
  const [draftFrame, setDraftFrame] = useState<AvatarFrameId>(save.avatarFrame || 'gold');
  const [confirmReset, setConfirmReset] = useState(false);

  const activeFrameCls =
    AVATAR_FRAMES.find((f) => f.id === (save.avatarFrame || 'gold'))?.cls || AVATAR_FRAMES[0].cls;

  const openEditor = () => {
    setDraftName(save.nickname);
    setDraftFlag(save.countryFlag || '🌐');
    setDraftBio(save.playerBio || 'Arena Challenger');
    setDraftFrame(save.avatarFrame || 'gold');
    setEditingInfo(true);
  };

  const saveEditor = () => {
    const cleanName = draftName.trim() || 'Player';
    const cleanBio = draftBio.trim() || 'Arena Challenger';
    setNameInput(cleanName);
    if (onUpdateProfile) {
      onUpdateProfile({
        nickname: cleanName,
        countryFlag: draftFlag,
        playerBio: cleanBio,
        avatarFrame: draftFrame,
      });
    } else {
      onUpdateNickname(cleanName);
    }
    setEditingInfo(false);
  };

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
            <div className="flex items-center">
              <div className="relative flex items-center bg-[#0a1438] border border-white/15 rounded-l-lg pl-7 pr-3 h-8 min-w-[82px] justify-end">
                <CoinIcon size={26} className="absolute -left-2" />
                <span className="text-sm font-black tabular-nums">{save.coins.toLocaleString()}</span>
              </div>
              <div className="wz-btn-blue w-8 h-8 rounded-lg flex items-center justify-center text-white text-lg font-black leading-none pointer-events-none">
                +
              </div>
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
          ].map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-label={t.label}
                onClick={() => setTab(t.id)}
                className={`relative h-9 sm:h-11 rounded-t-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-all ${
                  active
                    ? 'wz-tab-active px-5 sm:px-7 min-w-[132px]'
                    : 'wz-tab-inactive w-14 sm:w-16'
                }`}
              >
                <span className="text-base sm:text-lg leading-none" aria-hidden="true">{t.icon}</span>
                {active && <span>{t.label}</span>}
                {t.badge > 0 && (
                  <span className="px-1.5 h-4 rounded-full bg-[#35ff42] text-[#05290d] text-[9px] font-black flex items-center justify-center tabular-nums">
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 wz-diamond-bg border-t-4 border-[#5d98f2] p-2.5 sm:p-4 overflow-y-auto wz-scroll">
        {tab === 'dossier' && (
          <div className="max-w-4xl mx-auto flex flex-row gap-4 sm:gap-6 items-start">
            {/* Left Identity Panel */}
            <div className="w-56 sm:w-68 flex flex-col gap-2.5 shrink-0">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={openEditor}
                  title="Edit profile info"
                  className={`relative w-20 h-20 rounded-2xl bg-gradient-to-b ${activeFrameCls} border-3 flex items-center justify-center shrink-0 cursor-pointer shadow-md active:scale-95 transition-transform`}
                >
                  <WormPreviewCanvas
                    skin={skin}
                    custom={save.customAppearance}
                    mode="face"
                    width={64}
                    height={64}
                  />
                  <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#1a4ec4] border-2 border-white text-[11px] flex items-center justify-center shadow">
                    ✏️
                  </span>
                </button>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-extrabold text-white/80 mb-1 tabular-nums">
                    XP {save.xp} / {xpNeeded}
                  </div>
                  <div className="h-4 rounded-full bg-[#0d1742] border-2 border-[#f2be42] overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#3ee040] to-[#98ff4f]"
                      style={{ width: `${Math.max(4, xpPct)}%` }}
                    />
                  </div>
                  <div className="mt-1 text-[10px] font-bold text-[#c7e2ff] truncate">
                    {save.playerBio || 'Arena Challenger'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 bg-[#163682]/80 border border-white/20 rounded-xl px-3 py-2">
                <button
                  type="button"
                  onClick={openEditor}
                  aria-label="Change country flag"
                  className="text-base leading-none cursor-pointer shrink-0"
                >
                  {save.countryFlag || '🌐'}
                </button>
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
                <button
                  type="button"
                  onClick={openEditor}
                  className="px-2 py-0.5 rounded-md bg-[#2b62d9] border border-[#9ec6ff]/70 text-[10px] font-black text-white cursor-pointer shrink-0"
                >
                  Edit
                </button>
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
                  aria-label="Reset progress"
                  onClick={() => {
                    if (confirmReset) {
                      onResetSave();
                      setConfirmReset(false);
                    } else {
                      setConfirmReset(true);
                    }
                  }}
                  className="wz-btn-red flex-1 h-11 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer border-2 border-[#ffc7cf]"
                >
                  {confirmReset ? (
                    <span>Tap to reset</span>
                  ) : (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <polyline points="3 6 5 6 21 6" />
                      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                      <path d="M10 11v6M14 11v6" />
                      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                    </svg>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onShare}
                  aria-label="Share profile"
                  className="wz-btn-blue flex-1 h-11 rounded-xl font-extrabold text-xs flex items-center justify-center cursor-pointer border-2 border-[#c2deff]"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
                    <circle cx="18" cy="5" r="2.6" fill="#ffffff" />
                    <circle cx="6" cy="12" r="2.6" fill="#ffffff" />
                    <circle cx="18" cy="19" r="2.6" fill="#ffffff" />
                    <line x1="8.6" y1="10.7" x2="15.4" y2="6.3" />
                    <line x1="8.6" y1="13.3" x2="15.4" y2="17.7" />
                  </svg>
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

      {/* Edit Profile Info Overlay */}
      {editingInfo && (
        <div
          className="absolute inset-0 z-50 bg-black/65 flex items-center justify-center p-3"
          onClick={() => setEditingInfo(false)}
        >
          <div
            className="w-full max-w-lg max-h-[90%] overflow-y-auto wz-scroll rounded-2xl bg-[#132969] border-3 border-[#8cbcff] p-4 flex flex-col gap-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#ffe838] wz-text-stroke">
                Edit Profile
              </h2>
              <CloseOrangeButton onClick={() => setEditingInfo(false)} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-extrabold text-white/85">Nickname (max 18)</span>
                <input
                  type="text"
                  maxLength={18}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="h-9 px-3 rounded-xl bg-[#0a1842] border-2 border-[#78a8ef] text-white text-xs sm:text-sm font-extrabold outline-none focus:border-[#ffe838]"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-extrabold text-white/85">Bio / Tagline (max 36)</span>
                <input
                  type="text"
                  maxLength={36}
                  value={draftBio}
                  onChange={(e) => setDraftBio(e.target.value)}
                  className="h-9 px-3 rounded-xl bg-[#0a1842] border-2 border-[#78a8ef] text-white text-xs sm:text-sm font-bold outline-none focus:border-[#ffe838]"
                />
              </label>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-extrabold text-white/85">Avatar Frame</span>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {AVATAR_FRAMES.map((fr) => (
                  <button
                    key={fr.id}
                    type="button"
                    onClick={() => setDraftFrame(fr.id)}
                    className={`h-9 rounded-xl bg-gradient-to-b ${fr.cls} border-2 text-[10px] font-black text-white wz-text-stroke cursor-pointer ${
                      draftFrame === fr.id ? 'ring-2 ring-[#ffe838] scale-[1.03]' : 'opacity-80'
                    }`}
                  >
                    {fr.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-extrabold text-white/85">Country Flag</span>
              <div className="grid grid-cols-8 gap-1.5 bg-[#0a1842] border border-white/15 rounded-xl p-2">
                {COUNTRY_FLAGS.map((flag) => (
                  <button
                    key={flag}
                    type="button"
                    onClick={() => setDraftFlag(flag)}
                    className={`h-8 rounded-lg text-lg flex items-center justify-center cursor-pointer ${
                      draftFlag === flag
                        ? 'bg-[#29c93c] ring-2 ring-[#b7ffbe]'
                        : 'bg-white/5 hover:bg-white/15'
                    }`}
                  >
                    {flag}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingInfo(false)}
                className="wz-btn-blue px-4 h-9 rounded-xl font-black text-xs text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveEditor}
                className="wz-btn-green px-5 h-9 rounded-xl font-black text-xs text-white cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
