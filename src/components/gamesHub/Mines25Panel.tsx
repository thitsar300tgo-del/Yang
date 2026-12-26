import { useEffect, useMemo, useState } from 'react';
import { Bomb, Diamond } from 'lucide-react';
import { formatMmk } from '../../data/catalog';
import { gamesAudio } from '../../utils/gamesAudio';
import { getImpliedRtpPercent, getWinFactor, normalizeMinesAllowedCounts } from '../../utils/gamesHub';
import { BetBar, GameStageHeader, GameStatStrip } from './BetBar';
import type { MiniGamePanelProps } from './gameTypes';

const TILES = 25;

function calcMult(found: number, mineCnt: number, rtpPct: number, cap: number): number {
  if (found <= 0) return 1;
  let prob = 1;
  for (let i = 0; i < found; i++) {
    prob *= (TILES - mineCnt - i) / (TILES - i);
  }
  return Number(Math.min(cap, Math.max(1.05, rtpPct / 100 / Math.max(0.001, prob))).toFixed(2));
}

export function Mines25Panel({
  config,
  mode,
  balance,
  muted,
  onToggleMute,
  onBack,
  onReserveStake,
  onSettleRound,
  onNotify,
}: MiniGamePanelProps) {
  const mineChoices = useMemo(
    () =>
      normalizeMinesAllowedCounts(
        config.minesAllowedCounts,
        config.minesMinCount ?? 1,
        config.minesMaxCount ?? 15,
      ),
    [config.minesAllowedCounts, config.minesMinCount, config.minesMaxCount],
  );
  const [stake, setStake] = useState(Math.min(config.maxBetMmk, Math.max(config.minBetMmk, 1000)));
  const [mineCnt, setMineCnt] = useState<number>(
    () => config.minesDefaultCount ?? mineChoices[0] ?? 3,
  );
  const [playing, setPlaying] = useState(false);
  const [mines, setMines] = useState<Set<number>>(new Set());
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [boomIdx, setBoomIdx] = useState<number | null>(null);
  const [revealAll, setRevealAll] = useState(false);
  const [lastWin, setLastWin] = useState(0);
  const [status, setStatus] = useState('မိုင်းအရေအတွက် ရွေးပြီး စတင်မယ် နှိပ်ပါ');

  useEffect(() => {
    setStake((s) => Math.min(config.maxBetMmk, Math.max(config.minBetMmk, s)));
  }, [config.minBetMmk, config.maxBetMmk]);

  useEffect(() => {
    if (!playing && !mineChoices.includes(mineCnt)) {
      setMineCnt(config.minesDefaultCount ?? mineChoices[0] ?? 3);
    }
  }, [mineChoices, mineCnt, playing, config.minesDefaultCount]);

  const safeFound = useMemo(() => {
    let n = 0;
    picked.forEach((i) => {
      if (!mines.has(i)) n += 1;
    });
    return n;
  }, [picked, mines]);

  const rtp = getImpliedRtpPercent(config);
  const curMult = useMemo(
    () => calcMult(safeFound, mineCnt, rtp, config.multiplierCap),
    [safeFound, mineCnt, rtp, config.multiplierCap],
  );

  const potentialWin = playing && safeFound > 0 ? Math.round(stake * curMult) : lastWin;

  const startRound = () => {
    const resv = onReserveStake(config.id, stake);
    if (!resv.ok) {
      onNotify(resv.error || 'လောင်းကြေး မလုံလောက်ပါ။', 'error');
      return;
    }
    gamesAudio.click();
    const set = new Set<number>();
    while (set.size < mineCnt) set.add(Math.floor(Math.random() * TILES));
    setMines(set);
    setPicked(new Set());
    setBoomIdx(null);
    setRevealAll(false);
    setLastWin(0);
    setPlaying(true);
    setStatus('(?) အကွက်များကို ဖွင့်ပြီး အချိန်မရွေး Cash Out လုပ်ပါ');
  };

  const tapTile = (idx: number) => {
    if (!playing || picked.has(idx)) return;
    let isMine = mines.has(idx);

    if (isMine && safeFound === 0 && Math.random() < Math.max(0, getWinFactor(config) - 0.45) * 0.6) {
      const safe = Array.from({ length: TILES }, (_, i) => i).find((i) => i !== idx && !mines.has(i));
      if (safe !== undefined) {
        const updated = new Set(mines);
        updated.delete(idx);
        updated.add(safe);
        setMines(updated);
        isMine = false;
      }
    }

    const next = new Set(picked);
    next.add(idx);
    setPicked(next);

    if (isMine) {
      gamesAudio.loss();
      setBoomIdx(idx);
      setPlaying(false);
      setRevealAll(true);
      setLastWin(0);
      onSettleRound({
        gameId: config.id,
        stakeMmk: stake,
        rawMultiplier: 0,
        summary: `Hit mine after ${safeFound} gem(s)`,
      });
      setStatus('Boom! မိုင်းထိသွားပါပြီ · ထပ်မံကြိုးစားပါ');
      return;
    }

    const newFound = safeFound + 1;
    gamesAudio.gem(newFound);

    if (newFound >= TILES - mineCnt) {
      const topM = calcMult(newFound, mineCnt, rtp, config.multiplierCap);
      setPlaying(false);
      setRevealAll(true);
      const res = onSettleRound({
        gameId: config.id,
        stakeMmk: stake,
        rawMultiplier: topM,
        isJackpot: true,
        summary: `Cleared all ${newFound} diamonds`,
      });
      setLastWin(res.payoutMmk);
      gamesAudio.jackpot();
      setStatus(`All Clear! +${formatMmk(res.payoutMmk)} MMK`);
    } else {
      const nxt = calcMult(newFound + 1, mineCnt, rtp, config.multiplierCap);
      setStatus(`💎 ${newFound} လုံးရပြီ · နောက်ထပ် ${nxt.toFixed(2)}x`);
    }
  };

  const cashOut = () => {
    if (!playing || safeFound <= 0) return;
    gamesAudio.win();
    setPlaying(false);
    setRevealAll(true);
    const res = onSettleRound({
      gameId: config.id,
      stakeMmk: stake,
      rawMultiplier: curMult,
      isJackpot: curMult >= 12,
      summary: `Mines cash-out ${safeFound} gem(s) (${curMult}x)`,
    });
    setLastWin(res.payoutMmk);
    setStatus(`Cash Out +${formatMmk(res.payoutMmk)} MMK (${res.appliedMultiplier.toFixed(2)}x)`);
    onNotify(`Cashed out ${formatMmk(res.payoutMmk)} MMK!`, 'success');
  };

  return (
    <div className="rounded-3xl bg-[linear-gradient(165deg,#301157_0%,#190730_58%,#0d031a_100%)] border-2 border-violet-400/60 p-3.5 text-white shadow-[0_12px_36px_rgba(48,17,87,0.48)] space-y-3">
      <GameStageHeader
        title="MINES 25"
        subtitle="Gem Hunt · 5×5"
        mode={mode}
        muted={muted}
        tone="purple"
        onBack={onBack}
        onToggleMute={onToggleMute}
      />

      <GameStatStrip
        tone="purple"
        stats={[
          { label: 'လက်ကျန်', value: formatMmk(balance) },
          {
            label: 'ကိန်း',
            value: `${curMult.toFixed(2)}x`,
            accent: 'text-amber-300',
          },
          {
            label: 'နိုင်ငွေ',
            value: potentialWin > 0 ? `+${formatMmk(potentialWin)}` : '0',
            accent: potentialWin > 0 ? 'text-emerald-300' : 'text-purple-100',
          },
        ]}
      />

      {/* Mine Count Selector (configured by Admin) */}
      <div
        className={`grid gap-1.5 ${
          mineChoices.length <= 2
            ? 'grid-cols-2'
            : mineChoices.length === 3
              ? 'grid-cols-3'
              : mineChoices.length === 4
                ? 'grid-cols-4'
                : 'grid-cols-5'
        }`}
      >
        {mineChoices.map((cnt) => (
          <button
            key={cnt}
            type="button"
            disabled={playing}
            onClick={() => {
              gamesAudio.click();
              setMineCnt(cnt);
            }}
            className={`min-h-[38px] rounded-xl border text-xs font-extrabold cursor-pointer transition-all disabled:opacity-45 ${
              mineCnt === cnt
                ? 'bg-violet-500 text-white border-violet-200 shadow-[0_0_12px_rgba(139,92,246,0.45)]'
                : 'bg-black/40 border-violet-400/25 text-purple-200/80 hover:text-white'
            }`}
          >
            {cnt} 💣
          </button>
        ))}
      </div>

      {/* 5×5 (?) Grid */}
      <div className="rounded-2xl bg-black/45 border border-violet-400/35 p-2.5 space-y-2">
        <div className="grid grid-cols-5 gap-1.5">
          {Array.from({ length: TILES }).map((_, idx) => {
            const shown = picked.has(idx) || revealAll;
            const isMine = mines.has(idx);
            const hit = boomIdx === idx;
            const userPicked = picked.has(idx);
            return (
              <button
                key={idx}
                type="button"
                disabled={!playing || picked.has(idx)}
                onClick={() => tapTile(idx)}
                aria-label={`Tile ${idx + 1}`}
                className={`aspect-square rounded-xl border flex items-center justify-center transition-all cursor-pointer disabled:cursor-default ${
                  hit
                    ? 'bg-red-600/90 border-red-200 text-white shadow-[0_0_14px_rgba(239,68,68,0.55)]'
                    : shown && isMine
                      ? 'bg-red-950/75 border-red-500/45 text-red-300'
                      : shown && !isMine
                        ? userPicked
                          ? 'bg-gradient-to-br from-emerald-500 to-teal-700 border-emerald-200 text-white shadow-[0_0_12px_rgba(16,185,129,0.4)]'
                          : 'bg-white/5 border-white/10 text-violet-300/40'
                        : 'bg-purple-900/55 hover:bg-purple-800/75 border-violet-400/35 text-violet-200/85 active:scale-95'
                }`}
              >
                {shown ? (
                  isMine ? (
                    <Bomb className="w-5 h-5" />
                  ) : (
                    <Diamond className="w-5 h-5" />
                  )
                ) : (
                  <span className="text-base font-black select-none">?</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="text-center text-[11px] text-purple-100/90">{status}</div>
      </div>

      <BetBar config={config} stake={stake} disabled={playing} tone="purple" onChangeStake={setStake} />

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={!playing || safeFound <= 0}
          onClick={cashOut}
          className="min-h-[48px] rounded-2xl bg-gradient-to-b from-amber-300 to-amber-500 border-2 border-amber-100 text-stone-950 text-sm font-black cursor-pointer disabled:opacity-40"
        >
          Cash Out
        </button>

        <button
          type="button"
          disabled={playing}
          onClick={startRound}
          className="min-h-[48px] rounded-2xl bg-gradient-to-b from-fuchsia-500 via-violet-600 to-purple-800 border-2 border-violet-200/75 text-white text-sm font-black cursor-pointer disabled:opacity-45"
        >
          စတင်မယ်
        </button>
      </div>
    </div>
  );
}
