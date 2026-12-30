import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Anchor,
  Crown,
  Flame,
  Gem,
  Heart,
  Moon,
  Shield,
  Sparkles,
  Star,
  Sun,
  Swords,
  Zap,
} from 'lucide-react';
import { gamesAudio } from '../../utils/gamesAudio';
import { GAME_DIFFICULTY_RAMP } from '../../utils/gamesHub';
import {
  AmbientMotes,
  ConfettiBurst,
  GameStartFlash,
  GameTimerBar,
  MilestoneToast,
  usePrefersReducedMotion,
  useTierMilestone,
} from './gameEffects';
import type { InternalGameEngineProps } from './gameTypes';

interface HeroCard {
  uid: number;
  pairId: number;
  label: string;
  color: string;
  Icon: typeof Crown;
}

const HERO_DEFS = [
  { pairId: 0, label: 'Crown', color: 'text-amber-300', Icon: Crown },
  { pairId: 1, label: 'Shield', color: 'text-sky-300', Icon: Shield },
  { pairId: 2, label: 'Flame', color: 'text-orange-400', Icon: Flame },
  { pairId: 3, label: 'Sword', color: 'text-rose-300', Icon: Swords },
  { pairId: 4, label: 'Gem', color: 'text-cyan-300', Icon: Gem },
  { pairId: 5, label: 'Star', color: 'text-yellow-200', Icon: Star },
  { pairId: 6, label: 'Heart', color: 'text-pink-300', Icon: Heart },
  { pairId: 7, label: 'Spark', color: 'text-emerald-300', Icon: Sparkles },
  { pairId: 8, label: 'Bolt', color: 'text-violet-300', Icon: Zap },
  { pairId: 9, label: 'Anchor', color: 'text-teal-300', Icon: Anchor },
  { pairId: 10, label: 'Sun', color: 'text-amber-200', Icon: Sun },
  { pairId: 11, label: 'Moon', color: 'text-indigo-300', Icon: Moon },
];

/** Endless escalating stages: smooth below 2,000 pts -> extreme at 2,000+ -> brutal at 5,000+. */
export function getMemoryStageParams(stage: number, score: number) {
  if (score >= GAME_DIFFICULTY_RAMP.brutalAtScore) {
    return {
      tier: 'brutal' as const,
      pairCount: 12,
      flipDelayMs: 190,
      pairPoints: 180,
      clearBonus: 520,
      missPenalty: 180,
      swapEveryMisses: 1,
      timeBonusSec: 8,
    };
  }
  if (score >= GAME_DIFFICULTY_RAMP.extremeAtScore) {
    return {
      tier: 'extreme' as const,
      pairCount: 10,
      flipDelayMs: 260,
      pairPoints: 165,
      clearBonus: 440,
      missPenalty: 90,
      swapEveryMisses: 2,
      timeBonusSec: 12,
    };
  }
  return {
    tier: 'normal' as const,
    pairCount: stage === 1 ? 6 : 8,
    flipDelayMs: stage === 1 ? 480 : 380,
    pairPoints: stage === 1 ? 130 : 160,
    clearBonus: stage === 1 ? 320 : 420,
    missPenalty: stage === 1 ? 25 : 40,
    swapEveryMisses: 0,
    timeBonusSec: stage === 1 ? 24 : 18,
  };
}

let uidCounter = 1;
function buildShuffledDeck(pairCount: number): HeroCard[] {
  const chosen = HERO_DEFS.slice(0, Math.min(HERO_DEFS.length, pairCount));
  const deck: HeroCard[] = [];
  for (const def of chosen) {
    deck.push({ uid: uidCounter++, ...def });
    deck.push({ uid: uidCounter++, ...def });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

const SPARKLE_DIRS = [
  { dx: '-20px', dy: '-18px' },
  { dx: '20px', dy: '-18px' },
  { dx: '-22px', dy: '14px' },
  { dx: '22px', dy: '14px' },
];

export function HeroMemoryMatchEngine({ config, onFinish }: InternalGameEngineProps) {
  const startDuration = config.durationSec || 55;
  const reducedMotion = usePrefersReducedMotion();
  const finishedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const [stage, setStage] = useState(1);
  const [score, setScore] = useState(0);
  const [deck, setDeck] = useState<HeroCard[]>(() => buildShuffledDeck(6));
  const [flipped, setFlipped] = useState<number[]>([]);
  const [matched, setMatched] = useState<number[]>([]);
  const [justMatchedPair, setJustMatchedPair] = useState<number | null>(null);
  const [mismatchUids, setMismatchUids] = useState<number[]>([]);
  const [timeLeft, setTimeLeft] = useState(startDuration);
  const [locked, setLocked] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [stageBurstKey, setStageBurstKey] = useState(0);
  const [scorePop, setScorePop] = useState<{ id: number; text: string; color: string } | null>(null);
  const [flashKey, setFlashKey] = useState(0);

  const stageRef = useRef(1);
  const scoreRef = useRef(0);
  const popIdRef = useRef(1);
  const deadlineRef = useRef(Date.now() + startDuration * 1000);
  const missesInStageRef = useRef(0);
  const activePairCountRef = useRef(6);
  const milestone = useTierMilestone(score);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const tid = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== tid);
      fn();
    }, ms);
    timersRef.current.push(tid);
  }, []);

  useEffect(() => {
    return () => {
      for (const tid of timersRef.current) window.clearTimeout(tid);
      timersRef.current = [];
    };
  }, []);

  useEffect(() => {
    deadlineRef.current = Date.now() + startDuration * 1000;
    const id = window.setInterval(() => {
      const rem = Math.max(0, (deadlineRef.current - Date.now()) / 1000);
      setTimeLeft(Math.ceil(rem));
      if (rem <= 0 && !finishedRef.current) {
        finishedRef.current = true;
        window.clearInterval(id);
        gamesAudio.win();
        onFinish(scoreRef.current);
      }
    }, 120);
    return () => window.clearInterval(id);
  }, [onFinish, startDuration]);

  const handleFlip = (card: HeroCard) => {
    if (finishedRef.current || locked) return;
    if (flipped.includes(card.uid) || matched.includes(card.pairId)) return;

    gamesAudio.click();
    const nextFlipped = [...flipped, card.uid];
    setFlipped(nextFlipped);

    if (nextFlipped.length !== 2) return;

    setLocked(true);
    const params = getMemoryStageParams(stageRef.current, scoreRef.current);
    const first = deck.find((c) => c.uid === nextFlipped[0])!;
    const second = card;

    if (first.pairId === second.pairId) {
      const nextMatched = [...matched, first.pairId];
      scoreRef.current += params.pairPoints;
      setMatched(nextMatched);
      setJustMatchedPair(first.pairId);
      setFlipped([]);
      setLocked(false);
      gamesAudio.gem(nextMatched.length);
      schedule(() => setJustMatchedPair((p) => (p === first.pairId ? null : p)), 520);

      if (nextMatched.length >= activePairCountRef.current) {
        const remSec = Math.max(0, (deadlineRef.current - Date.now()) / 1000);
        const speedBonus = Math.min(240, Math.round(remSec * 8));
        scoreRef.current += params.clearBonus + speedBonus;
        setScore(scoreRef.current);
        setScorePop({
          id: popIdRef.current++,
          text: `+${params.pairPoints + params.clearBonus + speedBonus}`,
          color: 'text-amber-200',
        });

        const nextStage = stageRef.current + 1;
        stageRef.current = nextStage;
        const nextParams = getMemoryStageParams(nextStage, scoreRef.current);
        activePairCountRef.current = nextParams.pairCount;
        missesInStageRef.current = 0;

        // Add bonus time capped at 55s
        const nextRemMs = Math.min(
          startDuration * 1000,
          Math.max(0, deadlineRef.current - Date.now()) + params.timeBonusSec * 1000,
        );
        deadlineRef.current = Date.now() + nextRemMs;
        gamesAudio.jackpot();
        setStageBurstKey((k) => k + 1);
        setBanner(
          `Stage ${nextStage}! +${params.timeBonusSec}s${
            nextParams.swapEveryMisses > 0 ? ' · CARDS SWAP!' : ''
          }`,
        );
        schedule(() => setBanner(null), 1200);
        schedule(() => {
          setStage(nextStage);
          setDeck(buildShuffledDeck(nextParams.pairCount));
          setMatched([]);
          setFlipped([]);
        }, 280);
      } else {
        setScore(scoreRef.current);
        setScorePop({
          id: popIdRef.current++,
          text: `+${params.pairPoints}`,
          color: 'text-emerald-200',
        });
      }
    } else {
      missesInStageRef.current += 1;
      scoreRef.current = Math.max(0, scoreRef.current - params.missPenalty);
      setScore(scoreRef.current);
      setMismatchUids([first.uid, second.uid]);
      setFlashKey((k) => k + 1);
      setScorePop({
        id: popIdRef.current++,
        text: `-${params.missPenalty}`,
        color: 'text-rose-200',
      });
      gamesAudio.loss();

      const shouldSwap =
        params.swapEveryMisses > 0 &&
        missesInStageRef.current % params.swapEveryMisses === 0;

      schedule(() => {
        if (shouldSwap) {
          setDeck((prev) => {
            const openIdxs = prev
              .map((c, idx) => (matched.includes(c.pairId) ? -1 : idx))
              .filter((idx) => idx >= 0);
            if (openIdxs.length < 2) return prev;
            const i = openIdxs[Math.floor(Math.random() * openIdxs.length)];
            let j = openIdxs[Math.floor(Math.random() * openIdxs.length)];
            if (j === i) j = openIdxs[(openIdxs.indexOf(i) + 1) % openIdxs.length];
            const copy = [...prev];
            [copy[i], copy[j]] = [copy[j], copy[i]];
            return copy;
          });
        }
        setMismatchUids([]);
        setFlipped([]);
        setLocked(false);
      }, params.flipDelayMs);
    }
  };

  const params = getMemoryStageParams(stage, score);

  return (
    <div
      className={`relative flex-1 min-h-0 flex flex-col justify-between p-3 overflow-hidden bg-gradient-to-b yy-game-bg-shift ${
        params.tier === 'brutal'
          ? 'from-rose-950 via-slate-950 to-black'
          : params.tier === 'extreme'
            ? 'from-purple-950 via-slate-900 to-slate-950'
            : 'from-emerald-950 via-slate-900 to-slate-950'
      }`}
    >
      <GameTimerBar
        current={timeLeft}
        max={startDuration}
        accentClass="from-emerald-400 to-amber-300"
      />
      <AmbientMotes
        color={params.tier === 'brutal' ? 'rgba(251, 113, 133, 0.48)' : 'rgba(52, 211, 153, 0.48)'}
        count={10}
      />
      <GameStartFlash label="MATCH!" />
      <MilestoneToast milestone={milestone} />

      {stageBurstKey > 0 && (
        <ConfettiBurst
          burstKey={`stage-${stageBurstKey}`}
          count={26}
          originX={50}
          originY={36}
          colors={['#34d399', '#fbbf24', '#38bdf8', '#fde68a', '#c084fc']}
        />
      )}

      {!reducedMotion && flashKey > 0 && mismatchUids.length > 0 && (
        <div
          key={`fl-${flashKey}`}
          className="pointer-events-none absolute inset-0 z-20 yy-flash-damage"
          aria-hidden="true"
        />
      )}

      {/* Glass HUD */}
      <div className="relative z-10 flex items-center justify-between gap-2 text-xs font-mono-num font-black">
        <div className="px-3 py-1.5 rounded-xl yy-glass-hud inline-flex items-center gap-2">
          <span>
            S{stage}:{' '}
            <span className="text-emerald-300">
              {matched.length}/{activePairCountRef.current}
            </span>
          </span>
          <span className="text-amber-300">{score.toLocaleString()} pts</span>
          {params.tier !== 'normal' && (
            <span
              className={`text-[10px] uppercase ${
                params.tier === 'brutal' ? 'text-rose-400' : 'text-fuchsia-300'
              }`}
            >
              {params.tier}
            </span>
          )}
        </div>
        <div
          className={`px-3 py-1.5 rounded-xl yy-glass-hud ${
            timeLeft <= 10 ? 'text-rose-300 animate-pulse' : 'text-amber-200'
          }`}
        >
          {timeLeft}s
        </div>
      </div>

      {/* Floating score delta popup */}
      {scorePop && (
        <div
          key={scorePop.id}
          className={`pointer-events-none absolute left-1/2 top-16 z-30 yy-float-pop font-mono-num font-black text-xl drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)] ${scorePop.color}`}
          aria-hidden="true"
        >
          {scorePop.text}
        </div>
      )}

      {banner && (
        <div className="relative z-20 text-center text-xs font-black text-amber-200 drop-shadow mt-1 animate-pulse">
          {banner}
        </div>
      )}

      {/* 3D Card Board */}
      <div className="relative z-10 flex-1 min-h-0 overflow-y-auto flex items-center justify-center my-2">
        <div className="grid grid-cols-4 gap-2 w-full max-w-sm p-1">
          {deck.map((card, idx) => {
            const isMatched = matched.includes(card.pairId);
            const isOpen = isMatched || flipped.includes(card.uid);
            const isMismatch = mismatchUids.includes(card.uid);
            const isFreshMatch = justMatchedPair === card.pairId;
            const IconComp = card.Icon;

            return (
              <button
                key={card.uid}
                type="button"
                onClick={() => handleFlip(card)}
                disabled={isOpen || locked}
                style={{ ['--yy-enter-delay' as string]: `${Math.min(idx, 16) * 22}ms` }}
                className={`yy-card-perspective yy-card-enter aspect-square min-h-[50px] cursor-pointer disabled:cursor-default transition-transform duration-150 ${
                  !isOpen && !locked ? 'hover:-translate-y-0.5 active:scale-95' : ''
                } ${!reducedMotion && isMismatch ? 'yy-card-mismatch' : ''}`}
                aria-label={isOpen ? card.label : 'Hidden hero card'}
              >
                <div className={`yy-card-inner ${isOpen ? 'yy-card-inner--flipped' : ''}`}>
                  {/* Front (Hidden) */}
                  <div className="yy-card-face border-2 border-white/15 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 hover:border-emerald-400/60 shadow-lg">
                    <span className="text-lg font-black text-emerald-300/70 drop-shadow">?</span>
                  </div>

                  {/* Back (Revealed) */}
                  <div
                    className={`yy-card-face yy-card-back border-2 ${
                      isMatched
                        ? 'bg-gradient-to-br from-emerald-500/30 via-teal-900/80 to-emerald-950 border-emerald-300/85'
                        : isMismatch
                          ? 'bg-gradient-to-br from-rose-900/80 to-slate-900 border-rose-400'
                          : 'bg-gradient-to-br from-slate-800 to-slate-900 border-amber-300/90'
                    } ${isOpen && !reducedMotion ? 'yy-card-shine' : ''} ${
                      isMatched && !reducedMotion ? 'yy-card-matched-glow' : ''
                    }`}
                  >
                    <IconComp
                      className={`w-5 h-5 ${card.color} drop-shadow-[0_0_8px_rgba(255,255,255,0.22)]`}
                    />
                    <span className="text-[8px] font-bold text-white/85 mt-0.5 leading-none">
                      {card.label}
                    </span>
                  </div>
                </div>

                {/* Tiny sparkle burst on fresh match */}
                {!reducedMotion && isFreshMatch && (
                  <span className="pointer-events-none absolute inset-0 z-20" aria-hidden="true">
                    {SPARKLE_DIRS.map((d, si) => (
                      <span
                        key={si}
                        className="yy-droplet-burst left-1/2 top-1/2 w-2 h-2 bg-amber-200 shadow-[0_0_8px_rgba(253,224,71,0.9)]"
                        style={{
                          ['--yy-d-dx' as string]: d.dx,
                          ['--yy-d-dy' as string]: d.dy,
                        }}
                      />
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative z-10 text-center text-[11px] text-white/75 drop-shadow">
        Endless stages (6→8→10→12 pairs) · Past 2,000 pts: fast flash, -{params.missPenalty} miss &amp; card swaps
      </div>
    </div>
  );
}
