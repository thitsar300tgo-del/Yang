import { useEffect, useRef, useState } from 'react';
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

export function HeroMemoryMatchEngine({ config, onFinish }: InternalGameEngineProps) {
  const startDuration = config.durationSec || 55;
  const finishedRef = useRef(false);
  const [stage, setStage] = useState(1);
  const [score, setScore] = useState(0);
  const [deck, setDeck] = useState<HeroCard[]>(() => buildShuffledDeck(6));
  const [flipped, setFlipped] = useState<number[]>([]);
  const [matched, setMatched] = useState<number[]>([]);
  const [timeLeft, setTimeLeft] = useState(startDuration);
  const [locked, setLocked] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const stageRef = useRef(1);
  const scoreRef = useRef(0);
  const deadlineRef = useRef(Date.now() + startDuration * 1000);
  const missesInStageRef = useRef(0);
  const activePairCountRef = useRef(6);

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
      setFlipped([]);
      setLocked(false);
      gamesAudio.gem(nextMatched.length);

      if (nextMatched.length >= activePairCountRef.current) {
        const remSec = Math.max(0, (deadlineRef.current - Date.now()) / 1000);
        const speedBonus = Math.min(240, Math.round(remSec * 8));
        scoreRef.current += params.clearBonus + speedBonus;
        setScore(scoreRef.current);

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
        setBanner(
          `Stage ${nextStage}! +${params.timeBonusSec}s${
            nextParams.swapEveryMisses > 0 ? ' · CARDS SWAP!' : ''
          }`,
        );
        window.setTimeout(() => setBanner(null), 1100);
        window.setTimeout(() => {
          setStage(nextStage);
          setDeck(buildShuffledDeck(nextParams.pairCount));
          setMatched([]);
          setFlipped([]);
        }, 280);
      } else {
        setScore(scoreRef.current);
      }
    } else {
      missesInStageRef.current += 1;
      scoreRef.current = Math.max(0, scoreRef.current - params.missPenalty);
      setScore(scoreRef.current);
      gamesAudio.loss();

      const shouldSwap =
        params.swapEveryMisses > 0 &&
        missesInStageRef.current % params.swapEveryMisses === 0;

      window.setTimeout(() => {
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
        setFlipped([]);
        setLocked(false);
      }, params.flipDelayMs);
    }
  };

  const params = getMemoryStageParams(stage, score);

  return (
    <div
      className={`flex-1 min-h-0 flex flex-col justify-between p-3 bg-gradient-to-b ${
        params.tier === 'brutal'
          ? 'from-rose-950 via-slate-950 to-black'
          : params.tier === 'extreme'
            ? 'from-purple-950 via-slate-900 to-slate-950'
            : 'from-emerald-950 via-slate-900 to-slate-950'
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-xs font-mono-num font-black">
        <div className="px-3 py-1.5 rounded-xl bg-black/45 border border-white/15">
          S{stage}: <span className="text-emerald-300">{matched.length}/{activePairCountRef.current}</span>
          <span className="ml-2 text-amber-300">{score} pts</span>
          {params.tier !== 'normal' && (
            <span
              className={`ml-2 text-[10px] uppercase ${
                params.tier === 'brutal' ? 'text-rose-400' : 'text-fuchsia-300'
              }`}
            >
              {params.tier}
            </span>
          )}
        </div>
        <div className="px-3 py-1.5 rounded-xl bg-black/45 border border-white/15 text-amber-200">
          {timeLeft}s
        </div>
      </div>

      {banner && (
        <div className="text-center text-xs font-black text-amber-300 animate-pulse mt-1">
          {banner}
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto flex items-center justify-center my-2">
        <div className="grid grid-cols-4 gap-1.5 w-full max-w-sm">
          {deck.map((card) => {
            const isMatched = matched.includes(card.pairId);
            const isOpen = isMatched || flipped.includes(card.uid);
            const IconComp = card.Icon;
            return (
              <button
                key={card.uid}
                type="button"
                onClick={() => handleFlip(card)}
                disabled={isOpen || locked}
                className={`aspect-square min-h-[48px] rounded-xl border-2 flex flex-col items-center justify-center transition-all cursor-pointer active:scale-95 ${
                  isMatched
                    ? 'bg-emerald-500/20 border-emerald-400/70'
                    : isOpen
                      ? 'bg-slate-800 border-amber-400'
                      : 'bg-slate-900 border-white/15 hover:border-emerald-400/60'
                }`}
                aria-label={isOpen ? card.label : 'Hidden hero card'}
              >
                {isOpen ? (
                  <>
                    <IconComp className={`w-5 h-5 ${card.color}`} />
                    <span className="text-[8px] font-bold text-white/80 mt-0.5 leading-none">
                      {card.label}
                    </span>
                  </>
                ) : (
                  <span className="text-base font-black text-emerald-400/60">?</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="text-center text-[11px] text-white/75">
        Endless stages (6→8→10→12 pairs) · Past 2,000 pts: fast flash, -{params.missPenalty} miss &amp; card swaps
      </div>
    </div>
  );
}
