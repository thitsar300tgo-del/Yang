import { useCallback, useEffect, useRef, useState } from 'react';
import { gamesAudio } from '../../utils/gamesAudio';
import type { InternalGameEngineProps } from './gameTypes';

type StrikeKey = 'jab' | 'hook' | 'elbow' | 'knee';

const STRIKES: { key: StrikeKey; label: string; hotkey: string; color: string }[] = [
  { key: 'jab', label: 'JAB', hotkey: '1 / A', color: 'bg-sky-600 border-sky-400' },
  { key: 'hook', label: 'HOOK', hotkey: '2 / S', color: 'bg-amber-600 border-amber-400' },
  { key: 'elbow', label: 'ELBOW', hotkey: '3 / D', color: 'bg-rose-600 border-rose-400' },
  { key: 'knee', label: 'KNEE', hotkey: '4 / F', color: 'bg-emerald-600 border-emerald-400' },
];

function makeSequence(len: number): StrikeKey[] {
  const keys: StrikeKey[] = ['jab', 'hook', 'elbow', 'knee'];
  return Array.from({ length: len }, () => keys[Math.floor(Math.random() * keys.length)]);
}

function getStrikeWindowMs(roundNum: number): number {
  return Math.max(1350, Math.round(2600 - (roundNum - 1) * 120));
}

export function LethweiComboClashEngine({ config, onFinish }: InternalGameEngineProps) {
  const durationSec = config.durationSec || 38;
  const finishedRef = useRef(false);
  const [timeLeft, setTimeLeft] = useState(durationSec);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [roundNum, setRoundNum] = useState(1);
  const [sequence, setSequence] = useState<StrikeKey[]>(() => makeSequence(4));
  const [stepIndex, setStepIndex] = useState(0);
  const [strikeProgress, setStrikeProgress] = useState(1);
  const [feedback, setFeedback] = useState<'hit' | 'miss' | 'timeout' | 'clear' | null>(null);
  const [accuracy, setAccuracy] = useState({ hits: 0, total: 0 });

  const scoreRef = useRef(0);
  const comboRef = useRef(0);
  const roundRef = useRef(1);
  const seqRef = useRef<StrikeKey[]>(sequence);
  const stepRef = useRef(0);
  const strikeDeadlineRef = useRef(Date.now() + getStrikeWindowMs(1));

  const applyPenalty = useCallback((kind: 'miss' | 'timeout') => {
    comboRef.current = 0;
    setCombo(0);
    scoreRef.current = Math.max(0, scoreRef.current - 12);
    setScore(scoreRef.current);
    setAccuracy((a) => ({ hits: a.hits, total: a.total + 1 }));
    gamesAudio.loss();
    setFeedback(kind);
    strikeDeadlineRef.current = Date.now() + getStrikeWindowMs(roundRef.current);
    window.setTimeout(() => setFeedback(null), 240);
  }, []);

  useEffect(() => {
    const startMs = Date.now();
    strikeDeadlineRef.current = startMs + getStrikeWindowMs(1);
    const id = window.setInterval(() => {
      const now = Date.now();
      const rem = Math.max(0, durationSec - (now - startMs) / 1000);
      setTimeLeft(Math.ceil(rem));
      if (rem <= 0 && !finishedRef.current) {
        finishedRef.current = true;
        window.clearInterval(id);
        gamesAudio.win();
        onFinish(scoreRef.current);
        return;
      }
      const winMs = getStrikeWindowMs(roundRef.current);
      const strikeRem = strikeDeadlineRef.current - now;
      if (strikeRem <= 0 && !finishedRef.current) {
        applyPenalty('timeout');
        setStrikeProgress(1);
      } else {
        setStrikeProgress(Math.max(0, Math.min(1, strikeRem / winMs)));
      }
    }, 60);
    return () => window.clearInterval(id);
  }, [applyPenalty, durationSec, onFinish]);

  const handleStrike = useCallback((key: StrikeKey) => {
    if (finishedRef.current) return;
    const expected = seqRef.current[stepRef.current];
    if (key === expected) {
      const nextCombo = comboRef.current + 1;
      comboRef.current = nextCombo;
      setCombo(nextCombo);
      setAccuracy((a) => ({ hits: a.hits + 1, total: a.total + 1 }));

      const pts = 6 + Math.min(10, nextCombo);
      scoreRef.current += pts;
      setScore(scoreRef.current);
      gamesAudio.gem(nextCombo);

      if (stepRef.current + 1 >= seqRef.current.length) {
        // Combo cleared!
        const bonus = 12 + roundRef.current * 2;
        scoreRef.current += bonus;
        setScore(scoreRef.current);
        const nextRound = roundRef.current + 1;
        roundRef.current = nextRound;
        setRoundNum(nextRound);
        const nextLen = Math.min(7, 4 + Math.floor((nextRound - 1) / 2));
        const nextSeq = makeSequence(nextLen);
        seqRef.current = nextSeq;
        stepRef.current = 0;
        setSequence(nextSeq);
        setStepIndex(0);
        setFeedback('clear');
      } else {
        stepRef.current += 1;
        setStepIndex(stepRef.current);
        setFeedback('hit');
      }
      strikeDeadlineRef.current = Date.now() + getStrikeWindowMs(roundRef.current);
      setStrikeProgress(1);
      window.setTimeout(() => setFeedback(null), 200);
    } else {
      applyPenalty('miss');
      setStrikeProgress(1);
    }
  }, [applyPenalty]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === '1' || e.key === 'a' || e.key === 'A') handleStrike('jab');
      else if (e.key === '2' || e.key === 's' || e.key === 'S') handleStrike('hook');
      else if (e.key === '3' || e.key === 'd' || e.key === 'D') handleStrike('elbow');
      else if (e.key === '4' || e.key === 'f' || e.key === 'F') handleStrike('knee');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleStrike]);

  const accPct =
    accuracy.total > 0 ? Math.round((accuracy.hits / accuracy.total) * 100) : 100;

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between p-4 bg-gradient-to-b from-amber-950 via-stone-900 to-slate-950">
      {/* HUD */}
      <div className="flex items-center justify-between gap-2 text-xs font-mono-num font-black">
        <div className="px-3 py-1.5 rounded-xl bg-black/45 border border-white/15">
          Score: <span className="text-amber-300">{score}</span>
          {combo >= 2 && <span className="ml-2 text-rose-300">Combo x{combo}</span>}
        </div>
        <div className="px-3 py-1.5 rounded-xl bg-black/45 border border-white/15 text-amber-200">
          {timeLeft}s · {accPct}%
        </div>
      </div>

      {/* Ring Arena & Prompted Strike Sequence */}
      <div className="flex-1 flex flex-col items-center justify-center gap-4 my-2">
        <div
          className={`w-full max-w-md rounded-2xl border p-4 text-center transition-colors ${
            feedback === 'clear'
              ? 'bg-emerald-500/20 border-emerald-400'
              : feedback === 'hit'
                ? 'bg-amber-500/20 border-amber-400'
                : feedback === 'miss' || feedback === 'timeout'
                  ? 'bg-rose-500/25 border-rose-400'
                  : 'bg-black/40 border-white/15'
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300 mb-2">
            Combo #{roundNum} — Hit in Order ({(getStrikeWindowMs(roundNum) / 1000).toFixed(2)}s / hit)
          </div>
          {/* Live shot-clock bar */}
          <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden mb-3">
            <div
              className={`h-full transition-all duration-75 ${
                strikeProgress < 0.35 ? 'bg-rose-500' : strikeProgress < 0.6 ? 'bg-amber-400' : 'bg-emerald-400'
              }`}
              style={{ width: `${Math.round(strikeProgress * 100)}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {sequence.map((s, idx) => {
              const info = STRIKES.find((x) => x.key === s)!;
              const done = idx < stepIndex;
              const active = idx === stepIndex;
              return (
                <div
                  key={`${roundNum}-${idx}`}
                  className={`min-w-[60px] px-2.5 py-2 rounded-xl border-2 text-xs font-black transition-transform ${
                    done
                      ? 'bg-emerald-500/30 border-emerald-400 text-emerald-100 scale-95 opacity-60'
                      : active
                        ? `${info.color} text-white scale-110 shadow-lg`
                        : 'bg-white/10 border-white/20 text-white/70'
                  }`}
                >
                  {done ? 'OK' : info.label}
                </div>
              );
            })}
          </div>
        </div>

        <div className="text-xs font-bold text-white/70">
          {feedback === 'clear'
            ? 'COMBO BONUS!'
            : feedback === 'timeout'
              ? 'Too slow! -12 pts & combo reset'
              : feedback === 'miss'
                ? 'Miss! -12 pts & combo reset'
                : `Next strike: ${STRIKES.find((x) => x.key === sequence[stepIndex])?.label}`}
        </div>
      </div>

      {/* Large Mobile Touch Controls */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-w-2xl w-full mx-auto pb-2">
        {STRIKES.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => handleStrike(s.key)}
            className={`min-h-[64px] rounded-2xl border-2 ${s.color} text-white font-black text-base active:scale-95 transition-transform cursor-pointer flex flex-col items-center justify-center`}
          >
            <span>{s.label}</span>
            <span className="text-[10px] font-mono-num opacity-80">{s.hotkey}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
