import { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { formatMmk } from '../../data/catalog';
import { gamesAudio } from '../../utils/gamesAudio';
import { getWinFactor } from '../../utils/gamesHub';
import { BetBar, GameStageHeader, GameStatStrip } from './BetBar';
import type { MiniGamePanelProps } from './gameTypes';

const SYMBOLS = [
  { id: '7', display: '7', name: '777', mult: 100 },
  { id: 'bar', display: 'BAR', name: 'BAR', mult: 50 },
  { id: 'diamond', display: '💎', name: 'Diamond', mult: 30 },
  { id: 'bell', display: '🔔', name: 'Bell', mult: 20 },
  { id: 'watermelon', display: '🍉', name: 'Melon', mult: 12 },
  { id: 'lemon', display: '🍋', name: 'Lemon', mult: 8 },
  { id: 'cherry', display: '🍒', name: 'Cherry', mult: 5 },
] as const;

type Grid3x3 = [
  [number, number, number],
  [number, number, number],
  [number, number, number],
];

function randomCell(): number {
  return Math.floor(Math.random() * SYMBOLS.length);
}

function makeGrid(centerRow: [number, number, number]): Grid3x3 {
  return [
    [randomCell(), randomCell(), randomCell()],
    centerRow,
    [randomCell(), randomCell(), randomCell()],
  ];
}

function SymbolBadge({ idx }: { idx: number }) {
  const sym = SYMBOLS[idx] || SYMBOLS[0];
  if (sym.id === '7') {
    return (
      <span className="text-3xl sm:text-4xl font-black text-amber-300 drop-shadow-[0_2px_8px_rgba(251,191,36,0.6)] leading-none tracking-tight">
        7
      </span>
    );
  }
  if (sym.id === 'bar') {
    return (
      <span className="px-2 py-0.5 rounded bg-gradient-to-b from-amber-200 to-amber-500 text-stone-950 font-black text-xs sm:text-sm tracking-wider border border-amber-100 shadow-xs">
        BAR
      </span>
    );
  }
  return <span className="text-2xl sm:text-3xl leading-none select-none">{sym.display}</span>;
}

export function Golden777Panel({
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
  const [stake, setStake] = useState(Math.min(config.maxBetMmk, Math.max(config.minBetMmk, 1000)));
  const [grid, setGrid] = useState<Grid3x3>([
    [6, 4, 5],
    [0, 0, 0],
    [3, 2, 1],
  ]);
  const [spinningCols, setSpinningCols] = useState<[boolean, boolean, boolean]>([false, false, false]);
  const [winningCenter, setWinningCenter] = useState(false);
  const [lastWin, setLastWin] = useState(0);
  const [autoSpin, setAutoSpin] = useState(false);
  const [resultText, setResultText] = useState('SPIN နှိပ်ပါ (သို့) အောက်သို့ Swipe လုပ်ပြီး လှည့်ပါ');
  const [pendingWin, setPendingWin] = useState<{
    stakeMmk: number;
    rawMultiplier: number;
    isJackpot: boolean;
    summary: string;
  } | null>(null);

  const timersRef = useRef<number[]>([]);
  const autoTimerRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const autoRef = useRef(autoSpin);
  const stakeRef = useRef(stake);
  const busyRef = useRef(false);
  const streakRef = useRef(0);

  autoRef.current = autoSpin;
  stakeRef.current = stake;

  useEffect(() => {
    setStake((s) => Math.min(config.maxBetMmk, Math.max(config.minBetMmk, s)));
  }, [config.minBetMmk, config.maxBetMmk]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (autoTimerRef.current) {
          window.clearTimeout(autoTimerRef.current);
          autoTimerRef.current = null;
        }
        setAutoSpin(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      timersRef.current.forEach((id) => {
        window.clearTimeout(id);
        window.clearInterval(id);
      });
      timersRef.current = [];
      if (autoTimerRef.current) {
        window.clearTimeout(autoTimerRef.current);
        autoTimerRef.current = null;
      }
    };
  }, []);

  const isBusy = spinningCols[0] || spinningCols[1] || spinningCols[2];
  busyRef.current = isBusy;

  const spinRef = useRef<() => void>(() => {});

  const handleSpin = useCallback(() => {
    if (busyRef.current || pendingWin) return;
    const currentStake = stakeRef.current;
    const resv = onReserveStake(config.id, currentStake);
    if (!resv.ok) {
      setAutoSpin(false);
      onNotify(resv.error || 'လောင်းကြေး မလုံလောက်ပါ။', 'error');
      return;
    }

    gamesAudio.lever();
    setSpinningCols([true, true, true]);
    setWinningCenter(false);
    setResultText('Spinning...');

    streakRef.current += 1;
    const noWinChance = Math.min(0.95, Math.max(0.1, (config.slotNoWinWeightPercent ?? 58) / 100));
    const winWindow = Math.max(0.05, 1 - noWinChance);
    const winFactor = getWinFactor(config);
    const r = Math.random();
    let centerTarget: [number, number, number];
    let rawMult = 0;
    let isJackpot = false;
    let summary = 'No match';

    const jpRule = config.slotJackpotRule ?? 'random_odds';
    const baseJpChance = config.jackpotTriggerChancePercent / 100;
    const jpEligible =
      jpRule === 'min_bet_threshold'
        ? currentStake >= (config.slotJackpotMinBetMmk ?? 1000)
        : jpRule === 'high_streak'
          ? streakRef.current >= 12
          : true;
    const effectiveJpChance = jpEligible
      ? jpRule === 'high_streak'
        ? Math.max(baseJpChance, 0.08)
        : baseJpChance
      : 0;

    if (r < effectiveJpChance) {
      streakRef.current = 0;
      centerTarget = [0, 0, 0];
      rawMult = SYMBOLS[0].mult;
      isJackpot = true;
      summary = 'Triple 777 JACKPOT';
    } else if (r < effectiveJpChance + winWindow * Math.min(0.45, winFactor * 0.45)) {
      const roll = Math.random();
      const idx =
        roll < 0.06 ? 1 : roll < 0.16 ? 2 : roll < 0.3 ? 3 : roll < 0.5 ? 4 : roll < 0.74 ? 5 : 6;
      centerTarget = [idx, idx, idx];
      rawMult = SYMBOLS[idx].mult;
      summary = `3× ${SYMBOLS[idx].name}`;
    } else if (r < effectiveJpChance + winWindow) {
      const idx = 2 + Math.floor(Math.random() * (SYMBOLS.length - 2));
      const other = (idx + 1 + Math.floor(Math.random() * (SYMBOLS.length - 1))) % SYMBOLS.length;
      centerTarget = Math.random() < 0.5 ? [idx, idx, other] : [other, idx, idx];
      rawMult = Number(Math.max(1.2, SYMBOLS[idx].mult * 0.18).toFixed(2));
      summary = `2× ${SYMBOLS[idx].name}`;
    } else {
      const a = randomCell();
      const b = (a + 1 + Math.floor(Math.random() * 2)) % SYMBOLS.length;
      const c = (b + 1 + Math.floor(Math.random() * 2)) % SYMBOLS.length;
      centerTarget = [a, b, c];
    }

    const finalGrid = makeGrid(centerTarget);

    const tickId = window.setInterval(() => {
      setGrid((prev) => [
        [randomCell(), prev[0][1], prev[0][2]],
        [randomCell(), prev[1][1], prev[1][2]],
        [randomCell(), prev[2][1], prev[2][2]],
      ]);
    }, 80);
    timersRef.current.push(tickId);

    const tickMid = window.setInterval(() => {
      setGrid((prev) => [
        [prev[0][0], randomCell(), randomCell()],
        [prev[1][0], randomCell(), randomCell()],
        [prev[2][0], randomCell(), randomCell()],
      ]);
    }, 95);
    timersRef.current.push(tickMid);

    const stopCol = (col: 0 | 1 | 2, ms: number) => {
      const t = window.setTimeout(() => {
        gamesAudio.reelStop();
        if (col === 0) window.clearInterval(tickId);
        if (col === 2) window.clearInterval(tickMid);

        setSpinningCols((prev) => {
          const next: [boolean, boolean, boolean] = [...prev] as [boolean, boolean, boolean];
          next[col] = false;
          return next;
        });
        setGrid((prev) => [
          [
            col === 0 ? finalGrid[0][0] : prev[0][0],
            col === 1 ? finalGrid[0][1] : prev[0][1],
            col === 2 ? finalGrid[0][2] : prev[0][2],
          ],
          [
            col === 0 ? finalGrid[1][0] : prev[1][0],
            col === 1 ? finalGrid[1][1] : prev[1][1],
            col === 2 ? finalGrid[1][2] : prev[1][2],
          ],
          [
            col === 0 ? finalGrid[2][0] : prev[2][0],
            col === 1 ? finalGrid[2][1] : prev[2][1],
            col === 2 ? finalGrid[2][2] : prev[2][2],
          ],
        ]);

        if (col === 2) {
          if (rawMult > 0) {
            const capped = Math.min(rawMult, config.multiplierCap);
            setWinningCenter(true);
            if (isJackpot) gamesAudio.jackpot();
            else gamesAudio.win();

            if (autoRef.current) {
              const res = onSettleRound({
                gameId: config.id,
                stakeMmk: currentStake,
                rawMultiplier: capped,
                isJackpot,
                summary,
              });
              setLastWin(res.payoutMmk);
              setResultText(`+${formatMmk(res.payoutMmk)} MMK (${res.appliedMultiplier}x)`);
              autoTimerRef.current = window.setTimeout(() => {
                if (autoRef.current) spinRef.current();
              }, 850);
            } else {
              setPendingWin({ stakeMmk: currentStake, rawMultiplier: capped, isJackpot, summary });
              setLastWin(Math.round(currentStake * capped));
              setResultText(`${summary} (×${capped}) · Collect သို့မဟုတ် Double-Up!`);
            }
          } else {
            gamesAudio.loss();
            setLastWin(0);
            onSettleRound({
              gameId: config.id,
              stakeMmk: currentStake,
              rawMultiplier: 0,
              summary,
            });
            setResultText('No match · ထပ်မံကြိုးစားပါ');
            if (autoRef.current) {
              autoTimerRef.current = window.setTimeout(() => {
                if (autoRef.current) spinRef.current();
              }, 750);
            }
          }
        }
      }, ms);
      timersRef.current.push(t);
    };

    stopCol(0, 440);
    stopCol(1, 760);
    stopCol(2, 1080);
  }, [config, onNotify, onReserveStake, onSettleRound, pendingWin]);

  spinRef.current = handleSpin;

  const toggleAuto = () => {
    gamesAudio.click();
    if (autoSpin) {
      setAutoSpin(false);
      if (autoTimerRef.current) window.clearTimeout(autoTimerRef.current);
      return;
    }
    setAutoSpin(true);
    if (!isBusy && !pendingWin) {
      autoTimerRef.current = window.setTimeout(() => spinRef.current(), 120);
    }
  };

  const handleCollect = () => {
    if (!pendingWin) return;
    gamesAudio.click();
    const res = onSettleRound({
      gameId: config.id,
      stakeMmk: pendingWin.stakeMmk,
      rawMultiplier: pendingWin.rawMultiplier,
      isJackpot: pendingWin.isJackpot,
      summary: pendingWin.summary,
    });
    setPendingWin(null);
    setLastWin(res.payoutMmk);
    setResultText(
      `+${formatMmk(res.payoutMmk)} MMK ရရှိပါပြီ${
        res.jackpotWonMmk > 0 ? ` (JP +${formatMmk(res.jackpotWonMmk)})` : ''
      }`,
    );
    onNotify(`Won ${formatMmk(res.payoutMmk)} MMK!`, 'success');
  };

  const handleDoubleUp = () => {
    if (!pendingWin) return;
    gamesAudio.click();
    const won = Math.random() < config.doubleUpOddsPercent / 100;
    if (won) {
      gamesAudio.jackpot();
      const mult = Math.min(pendingWin.rawMultiplier * 2, config.multiplierCap);
      const res = onSettleRound({
        gameId: config.id,
        stakeMmk: pendingWin.stakeMmk,
        rawMultiplier: mult,
        isJackpot: pendingWin.isJackpot,
        summary: `${pendingWin.summary} + Double-Up`,
      });
      setPendingWin(null);
      setLastWin(res.payoutMmk);
      setResultText(`Double-Up WON! +${formatMmk(res.payoutMmk)} MMK`);
      onNotify(`Double-Up hit! +${formatMmk(res.payoutMmk)} MMK`, 'success');
    } else {
      gamesAudio.loss();
      onSettleRound({
        gameId: config.id,
        stakeMmk: pendingWin.stakeMmk,
        rawMultiplier: 0,
        summary: `${pendingWin.summary} · Double-Up Lost`,
      });
      setPendingWin(null);
      setLastWin(0);
      setResultText('Double-Up missed · နောက်တစ်ကြိမ် ထပ်စမ်းပါ');
    }
  };

  return (
    <div
      className="rounded-3xl bg-[linear-gradient(165deg,#4f0c17_0%,#29050b_55%,#140205_100%)] border-2 border-amber-400/75 p-3.5 text-white shadow-[0_12px_36px_rgba(79,12,23,0.45)] space-y-3"
      onTouchStart={(e) => {
        touchStartYRef.current = e.touches[0]?.clientY ?? null;
      }}
      onTouchEnd={(e) => {
        const s = touchStartYRef.current;
        const end = e.changedTouches[0]?.clientY ?? null;
        touchStartYRef.current = null;
        if (s !== null && end !== null && end - s > 48) handleSpin();
      }}
    >
      <GameStageHeader
        title="GOLDEN 777"
        subtitle="Classic 3×3 Slot"
        mode={mode}
        muted={muted}
        tone="crimson"
        onBack={onBack}
        onToggleMute={onToggleMute}
      />

      <GameStatStrip
        tone="crimson"
        stats={[
          { label: 'လက်ကျန်', value: formatMmk(balance) },
          {
            label: 'နိုင်ငွေ',
            value: lastWin > 0 ? `+${formatMmk(lastWin)}` : '0',
            accent: lastWin > 0 ? 'text-emerald-300' : 'text-amber-100',
          },
          {
            label: 'JACKPOT',
            value: formatMmk(config.jackpotPoolMmk),
            accent: 'text-amber-300',
          },
        ]}
      />

      {/* 3×3 Reel Cabinet */}
      <div className="relative rounded-2xl bg-[linear-gradient(180deg,#1a0206_0%,#2b060d_50%,#140204_100%)] border-2 border-amber-400/70 p-2.5 shadow-inner">
        {/* Center Payline Indicator */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-1 top-1/2 -translate-y-1/2 h-[31%] rounded-xl border-2 border-amber-300/75 shadow-[0_0_16px_rgba(251,191,36,0.28)]"
        />

        <div className="grid grid-cols-3 gap-1.5 relative z-10">
          {[0, 1, 2].map((row) =>
            [0, 1, 2].map((col) => {
              const idx = grid[row][col];
              const isCenter = row === 1;
              return (
                <div
                  key={`${row}-${col}`}
                  className={`h-[64px] sm:h-[74px] rounded-xl flex items-center justify-center border transition-all ${
                    isCenter && winningCenter
                      ? 'bg-gradient-to-b from-amber-500/35 to-red-900/60 border-amber-200 scale-[1.03] shadow-[0_0_14px_rgba(251,191,36,0.5)]'
                      : isCenter
                        ? 'bg-black/45 border-amber-400/35'
                        : 'bg-black/55 border-amber-400/15 opacity-75'
                  } ${spinningCols[col] ? 'animate-pulse blur-[0.4px]' : ''}`}
                >
                  <SymbolBadge idx={idx} />
                </div>
              );
            }),
          )}
        </div>
      </div>

      {/* Status Bar */}
      <div className="rounded-xl bg-black/45 border border-amber-400/30 px-3 py-1.5 text-center text-[11px] font-medium text-amber-100 truncate">
        {resultText}
      </div>

      {/* Optional Collect / Double-Up */}
      {pendingWin && (
        <div className="rounded-2xl bg-red-950/90 border border-amber-300/70 p-2.5 space-y-2">
          <div className="flex items-center justify-between text-xs text-amber-200">
            <span className="inline-flex items-center gap-1 font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              +{formatMmk(Math.round(pendingWin.stakeMmk * pendingWin.rawMultiplier))} MMK
            </span>
            <span className="font-mono-num">Double-Up {config.doubleUpOddsPercent}%</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleCollect}
              className="min-h-[40px] rounded-xl bg-white/15 border border-white/25 text-xs font-bold text-white cursor-pointer"
            >
              Collect
            </button>
            <button
              type="button"
              onClick={handleDoubleUp}
              className="min-h-[40px] rounded-xl bg-gradient-to-r from-amber-300 to-amber-500 text-xs font-extrabold text-stone-950 cursor-pointer"
            >
              Double-Up 2×
            </button>
          </div>
        </div>
      )}

      {/* Bet Stepper */}
      <BetBar
        config={config}
        stake={stake}
        disabled={isBusy || Boolean(pendingWin)}
        tone="crimson"
        onChangeStake={setStake}
      />

      {/* Primary Green SPIN + AUTO toggle */}
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <button
          type="button"
          disabled={isBusy || Boolean(pendingWin)}
          onClick={handleSpin}
          className="min-h-[50px] rounded-2xl bg-gradient-to-b from-emerald-400 via-emerald-500 to-emerald-700 hover:brightness-105 active:scale-[0.98] border-2 border-emerald-200/80 text-white text-base font-black tracking-wider shadow-[0_6px_20px_rgba(16,185,129,0.4)] cursor-pointer disabled:opacity-50"
        >
          {isBusy ? 'SPINNING...' : 'SPIN'}
        </button>

        <button
          type="button"
          onClick={toggleAuto}
          className={`min-h-[50px] px-3.5 rounded-2xl border-2 text-[11px] font-extrabold tracking-wide cursor-pointer transition-all ${
            autoSpin
              ? 'bg-amber-400 text-stone-950 border-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.45)]'
              : 'bg-red-950/85 text-amber-200 border-amber-400/45'
          }`}
        >
          {autoSpin ? 'AUTO ON' : 'AUTO OFF'}
        </button>
      </div>

      {/* Bottom Paytable */}
      <div className="rounded-xl bg-black/45 border border-amber-400/30 p-2">
        <div className="grid grid-cols-7 gap-1 text-center">
          {SYMBOLS.map((sym) => (
            <div key={sym.id} className="rounded-lg bg-red-950/55 border border-amber-400/20 py-1">
              <div className="text-[11px] font-black leading-none text-amber-200">
                {sym.id === '7' ? '7' : sym.id === 'bar' ? 'BAR' : sym.display}
              </div>
              <div className="text-[9px] font-mono-num font-bold text-amber-300 mt-1">
                ×{sym.mult}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
