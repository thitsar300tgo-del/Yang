import { useEffect, useRef, useState } from 'react';
import {
  Anchor,
  Crown,
  Flame,
  Gem,
  Heart,
  Shield,
  Sparkles,
  Star,
  Swords,
  Zap,
} from 'lucide-react';
import { gamesAudio } from '../../utils/gamesAudio';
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
];

function buildShuffledDeck(): HeroCard[] {
  const deck: HeroCard[] = [];
  let uid = 1;
  for (const def of HERO_DEFS) {
    deck.push({ uid: uid++, ...def });
    deck.push({ uid: uid++, ...def });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function HeroMemoryMatchEngine({ config, onFinish }: InternalGameEngineProps) {
  const durationSec = config.durationSec || 42;
  const finishedRef = useRef(false);
  const [deck] = useState<HeroCard[]>(() => buildShuffledDeck());
  const [flipped, setFlipped] = useState<number[]>([]);
  const [matched, setMatched] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [timeLeft, setTimeLeft] = useState(durationSec);
  const [locked, setLocked] = useState(false);

  const matchedRef = useRef(0);
  const movesRef = useRef(0);
  const timeLeftRef = useRef(durationSec);

  const computeScore = (pairsCount: number, totalMoves: number, remSec: number) => {
    const pairScore = pairsCount * 20;
    const allClearedBonus = pairsCount === HERO_DEFS.length ? 55 : 0;
    const timeBonus =
      pairsCount === HERO_DEFS.length ? Math.max(0, Math.round(remSec * 2.5)) : 0;
    const movePenalty = Math.max(0, totalMoves - HERO_DEFS.length) * 6;
    return Math.max(0, pairScore + allClearedBonus + timeBonus - movePenalty);
  };

  useEffect(() => {
    const startMs = Date.now();
    const id = window.setInterval(() => {
      const rem = Math.max(0, durationSec - (Date.now() - startMs) / 1000);
      timeLeftRef.current = rem;
      setTimeLeft(Math.ceil(rem));
      if (rem <= 0 && !finishedRef.current) {
        finishedRef.current = true;
        window.clearInterval(id);
        gamesAudio.win();
        onFinish(computeScore(matchedRef.current, movesRef.current, 0));
      }
    }, 150);
    return () => window.clearInterval(id);
  }, [durationSec, onFinish]);

  const handleFlip = (card: HeroCard) => {
    if (finishedRef.current || locked) return;
    if (flipped.includes(card.uid) || matched.includes(card.pairId)) return;

    gamesAudio.click();
    const nextFlipped = [...flipped, card.uid];
    setFlipped(nextFlipped);

    if (nextFlipped.length === 2) {
      setLocked(true);
      const nextMoves = movesRef.current + 1;
      movesRef.current = nextMoves;
      setMoves(nextMoves);

      const first = deck.find((c) => c.uid === nextFlipped[0])!;
      const second = card;
      if (first.pairId === second.pairId) {
        const nextMatched = [...matched, first.pairId];
        matchedRef.current = nextMatched.length;
        setMatched(nextMatched);
        setFlipped([]);
        setLocked(false);
        gamesAudio.gem(nextMatched.length);

        if (nextMatched.length === HERO_DEFS.length && !finishedRef.current) {
          finishedRef.current = true;
          gamesAudio.jackpot();
          window.setTimeout(() => {
            onFinish(computeScore(nextMatched.length, nextMoves, timeLeftRef.current));
          }, 350);
        }
      } else {
        window.setTimeout(() => {
          setFlipped([]);
          setLocked(false);
        }, 430);
      }
    }
  };

  const liveScore = computeScore(matched.length, moves, timeLeft);

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between p-4 bg-gradient-to-b from-emerald-950 via-slate-900 to-slate-950">
      <div className="flex items-center justify-between gap-2 text-xs font-mono-num font-black">
        <div className="px-3 py-1.5 rounded-xl bg-black/45 border border-white/15">
          Pairs: <span className="text-emerald-300">{matched.length}/{HERO_DEFS.length}</span>
          <span className="ml-2 text-white/75">Moves: {moves}</span>
        </div>
        <div className="px-3 py-1.5 rounded-xl bg-black/45 border border-white/15 text-amber-200">
          {timeLeft}s · {liveScore} pts
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center my-2">
        <div className="grid grid-cols-4 gap-2 w-full max-w-sm">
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
                className={`aspect-square min-h-[56px] rounded-xl border-2 flex flex-col items-center justify-center transition-all cursor-pointer active:scale-95 ${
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
                    <IconComp className={`w-6 h-6 ${card.color}`} />
                    <span className="text-[9px] font-bold text-white/80 mt-0.5">
                      {card.label}
                    </span>
                  </>
                ) : (
                  <span className="text-lg font-black text-emerald-400/60">?</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="text-center text-[11px] text-white/70">
        Match all 10 hero pairs in 42s · Extra moves (-6) reduce score
      </div>
    </div>
  );
}
