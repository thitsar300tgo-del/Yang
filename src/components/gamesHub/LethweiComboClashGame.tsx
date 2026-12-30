import { useCallback, useEffect, useRef, useState } from 'react';
import { Flame } from 'lucide-react';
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

type StrikeKey = 'jab' | 'hook' | 'elbow' | 'knee';

interface ImpactFx {
  id: number;
  label: string;
  color: string;
  ringColor: string;
  isClear?: boolean;
}

const BASE_STRIKES: {
  key: StrikeKey;
  label: string;
  hotkey: string;
  color: string;
  glow: string;
}[] = [
  { key: 'jab', label: 'JAB', hotkey: '1 / A', color: 'bg-sky-600 border-sky-300', glow: 'shadow-sky-400/50' },
  { key: 'hook', label: 'HOOK', hotkey: '2 / S', color: 'bg-amber-600 border-amber-300', glow: 'shadow-amber-400/50' },
  { key: 'elbow', label: 'ELBOW', hotkey: '3 / D', color: 'bg-rose-600 border-rose-300', glow: 'shadow-rose-400/50' },
  { key: 'knee', label: 'KNEE', hotkey: '4 / F', color: 'bg-emerald-600 border-emerald-300', glow: 'shadow-emerald-400/50' },
];

function shuffleStrikes() {
  const arr = [...BASE_STRIKES];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function makeSequence(len: number): StrikeKey[] {
  const keys: StrikeKey[] = ['jab', 'hook', 'elbow', 'knee'];
  return Array.from({ length: len }, () => keys[Math.floor(Math.random() * keys.length)]);
}

/** Smooth below 2,000 pts -> sharp extreme escalation at 2,000+ and brutal at 5,000+. */
export function getLethweiParams(score: number) {
  if (score >= GAME_DIFFICULTY_RAMP.brutalAtScore) {
    const t = Math.min(1, (score - 5000) / 5000);
    return {
      tier: 'brutal' as const,
      windowMs: Math.round(680 - t * 180),
      seqLen: t > 0.5 ? 8 : 7,
      penalty: 600,
      shuffleMode: 'every_hit' as const,
    };
  }
  if (score >= GAME_DIFFICULTY_RAMP.extremeAtScore) {
    const t = (score - 2000) / 3000;
    return {
      tier: 'extreme' as const,
      windowMs: Math.round(1050 - t * 270),
      seqLen: t > 0.5 ? 6 : 5,
      penalty: 360,
      shuffleMode: 'every_round' as const,
    };
  }
  const t = Math.max(0, score) / 2000;
  return {
    tier: 'normal' as const,
    windowMs: Math.round(2300 - t * 550),
    seqLen: 4,
    penalty: 180,
    shuffleMode: 'none' as const,
  };
}

export function LethweiComboClashEngine({ config, onFinish }: InternalGameEngineProps) {
  const durationSec = config.durationSec || 65;
  const reducedMotion = usePrefersReducedMotion();
  const finishedRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const fxIdRef = useRef(1);

  const [timeLeft, setTimeLeft] = useState(durationSec);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [roundNum, setRoundNum] = useState(1);
  const [sequence, setSequence] = useState<StrikeKey[]>(() => makeSequence(4));
  const [stepIndex, setStepIndex] = useState(0);
  const [pads, setPads] = useState(BASE_STRIKES);
  const [strikeProgress, setStrikeProgress] = useState(1);
  const [feedback, setFeedback] = useState<'hit' | 'miss' | 'timeout' | 'clear' | null>(null);
  const [accuracy, setAccuracy] = useState({ hits: 0, total: 0 });
  const [lastPenalty, setLastPenalty] = useState(180);
  const [impact, setImpact] = useState<ImpactFx | null>(null);
  const [clearBurstKey, setClearBurstKey] = useState(0);
  const [isShaking, setIsShaking] = useState(false);
  const [flashKey, setFlashKey] = useState(0);
  const [pressedPad, setPressedPad] = useState<StrikeKey | null>(null);

  const scoreRef = useRef(0);
  const comboRef = useRef(0);
  const roundRef = useRef(1);
  const seqRef = useRef<StrikeKey[]>(sequence);
  const stepRef = useRef(0);
  const strikeDeadlineRef = useRef(Date.now() + getLethweiParams(0).windowMs);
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

  const applyPenalty = useCallback(
    (kind: 'miss' | 'timeout') => {
      const params = getLethweiParams(scoreRef.current);
      setLastPenalty(params.penalty);
      comboRef.current = 0;
      setCombo(0);
      scoreRef.current = Math.max(0, scoreRef.current - params.penalty);
      setScore(scoreRef.current);
      setAccuracy((a) => ({ hits: a.hits, total: a.total + 1 }));
      gamesAudio.loss();
      setFeedback(kind);
      setIsShaking(true);
      schedule(() => setIsShaking(false), 320);
      setFlashKey((k) => k + 1);
      setImpact({
        id: fxIdRef.current++,
        label: `-${params.penalty}`,
        color: 'text-rose-200',
        ringColor: 'rgba(248, 113, 113, 0.85)',
      });
      strikeDeadlineRef.current = Date.now() + getLethweiParams(scoreRef.current).windowMs;
      schedule(() => setFeedback(null), 240);
    },
    [schedule],
  );

  useEffect(() => {
    const startMs = Date.now();
    strikeDeadlineRef.current = startMs + getLethweiParams(0).windowMs;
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
      const winMs = getLethweiParams(scoreRef.current).windowMs;
      const strikeRem = strikeDeadlineRef.current - now;
      if (strikeRem <= 0 && !finishedRef.current) {
        applyPenalty('timeout');
        setStrikeProgress(1);
      } else {
        setStrikeProgress(Math.max(0, Math.min(1, strikeRem / winMs)));
      }
    }, 50);
    return () => window.clearInterval(id);
  }, [applyPenalty, durationSec, onFinish]);

  const handleStrike = useCallback(
    (key: StrikeKey) => {
      if (finishedRef.current) return;
      setPressedPad(key);
      schedule(() => setPressedPad((cur) => (cur === key ? null : cur)), 140);

      const expected = seqRef.current[stepRef.current];
      if (key === expected) {
        const nextCombo = comboRef.current + 1;
        comboRef.current = nextCombo;
        setCombo(nextCombo);
        setAccuracy((a) => ({ hits: a.hits + 1, total: a.total + 1 }));

        const pts = 55 + Math.min(165, nextCombo * 8);
        scoreRef.current += pts;
        const postParams = getLethweiParams(scoreRef.current);
        gamesAudio.gem(nextCombo);

        if (stepRef.current + 1 >= seqRef.current.length) {
          const bonus = 140 + roundRef.current * 25;
          scoreRef.current += bonus;
          const afterBonusParams = getLethweiParams(scoreRef.current);
          const nextRound = roundRef.current + 1;
          roundRef.current = nextRound;
          setRoundNum(nextRound);
          const nextSeq = makeSequence(afterBonusParams.seqLen);
          seqRef.current = nextSeq;
          stepRef.current = 0;
          setSequence(nextSeq);
          setStepIndex(0);
          setFeedback('clear');
          setClearBurstKey((k) => k + 1);
          setImpact({
            id: fxIdRef.current++,
            label: `+${pts + bonus}`,
            color: 'text-emerald-200',
            ringColor: 'rgba(52, 211, 153, 0.9)',
            isClear: true,
          });
          if (afterBonusParams.shuffleMode !== 'none') {
            setPads(shuffleStrikes());
          } else {
            setPads(BASE_STRIKES);
          }
        } else {
          stepRef.current += 1;
          setStepIndex(stepRef.current);
          setFeedback('hit');
          setImpact({
            id: fxIdRef.current++,
            label: `+${pts}`,
            color: 'text-amber-200',
            ringColor: 'rgba(251, 191, 36, 0.85)',
          });
          if (postParams.shuffleMode === 'every_hit') {
            setPads(shuffleStrikes());
          }
        }
        setScore(scoreRef.current);
        strikeDeadlineRef.current = Date.now() + getLethweiParams(scoreRef.current).windowMs;
        setStrikeProgress(1);
        schedule(() => setFeedback(null), 200);
      } else {
        applyPenalty('miss');
        setStrikeProgress(1);
      }
    },
    [applyPenalty, schedule],
  );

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

  const params = getLethweiParams(score);
  const accPct = accuracy.total > 0 ? Math.round((accuracy.hits / accuracy.total) * 100) : 100;
  const expectedKey = sequence[stepIndex];
  const flameHot = combo >= 10;
  const flameWarm = combo >= 4;

  return (
    <div
      className={`relative flex-1 min-h-0 flex flex-col justify-between p-4 overflow-hidden bg-gradient-to-b yy-game-bg-shift ${
        params.tier === 'brutal'
          ? 'from-red-950 via-stone-950 to-black'
          : params.tier === 'extreme'
            ? 'from-rose-950 via-stone-900 to-slate-950'
            : 'from-amber-950 via-stone-900 to-slate-950'
      } ${!reducedMotion && isShaking ? 'yy-shake-md' : ''}`}
    >
      <GameTimerBar
        current={timeLeft}
        max={durationSec}
        accentClass="from-amber-400 to-rose-400"
      />
      <AmbientMotes
        color={params.tier === 'brutal' ? 'rgba(251, 113, 133, 0.55)' : 'rgba(251, 146, 60, 0.48)'}
        count={11}
      />
      <GameStartFlash label="FIGHT!" />
      <MilestoneToast milestone={milestone} />

      {clearBurstKey > 0 && (
        <ConfettiBurst
          burstKey={`round-${clearBurstKey}`}
          count={22}
          originX={50}
          originY={46}
          colors={['#fbbf24', '#fb7185', '#34d399', '#fde68a', '#f97316']}
        />
      )}

      {/* Damage vignette flash */}
      {!reducedMotion && flashKey > 0 && (feedback === 'miss' || feedback === 'timeout') && (
        <div
          key={`fl-${flashKey}`}
          className="pointer-events-none absolute inset-0 z-20 yy-flash-damage"
          aria-hidden="true"
        />
      )}

      {/* Top Glass HUD */}
      <div className="relative z-10 flex items-center justify-between gap-2 text-xs font-mono-num font-black">
        <div
          className={`px-3 py-1.5 rounded-xl yy-glass-hud inline-flex items-center gap-1.5 ${
            flameHot ? 'yy-combo-flame--hot' : flameWarm ? 'yy-combo-flame' : ''
          }`}
        >
          <span>
            Score: <span className="text-amber-300">{score.toLocaleString()}</span>
          </span>
          {combo >= 2 && (
            <span className="inline-flex items-center gap-0.5 text-rose-300">
              {flameWarm && (
                <Flame
                  className={`w-3.5 h-3.5 ${
                    flameHot ? 'text-yellow-300' : 'text-orange-400'
                  }`}
                />
              )}
              x{combo}
            </span>
          )}
          {params.tier !== 'normal' && (
            <span
              className={`text-[10px] uppercase ${
                params.tier === 'brutal' ? 'text-rose-400' : 'text-amber-400'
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
          {timeLeft}s · {accPct}%
        </div>
      </div>

      {/* Arena Center */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center gap-4 my-2">
        {/* Impact burst ring, strike trail & floating score */}
        {impact && (
          <div
            key={impact.id}
            className="pointer-events-none absolute left-1/2 top-1/2 z-20"
            aria-hidden="true"
          >
            {!reducedMotion && (
              <>
                <span
                  className="yy-impact-ring block border-4"
                  style={{
                    width: impact.isClear ? '130px' : '84px',
                    height: impact.isClear ? '130px' : '84px',
                    borderColor: impact.ringColor,
                  }}
                />
                {feedback !== 'miss' && feedback !== 'timeout' && (
                  <span
                    className="yy-strike-trail block absolute left-1/2 top-1/2 h-2 w-44 rounded-full bg-gradient-to-r from-transparent via-amber-200 to-transparent"
                  />
                )}
              </>
            )}
            <div
              className={`yy-float-pop absolute left-1/2 -top-10 whitespace-nowrap font-mono-num font-black text-2xl drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] ${impact.color}`}
            >
              {impact.label}
            </div>
          </div>
        )}

        <div
          className={`w-full max-w-md rounded-2xl border p-4 text-center backdrop-blur-md shadow-2xl transition-all duration-150 ${
            feedback === 'clear'
              ? 'bg-emerald-500/22 border-emerald-300 shadow-emerald-500/30 scale-[1.02]'
              : feedback === 'hit'
                ? 'bg-amber-500/22 border-amber-300 shadow-amber-500/30 scale-[1.01]'
                : feedback === 'miss' || feedback === 'timeout'
                  ? 'bg-rose-500/28 border-rose-300 shadow-rose-500/35'
                  : 'bg-black/45 border-white/15'
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300 mb-2">
            Combo #{roundNum} — {(params.windowMs / 1000).toFixed(2)}s / hit
            {params.shuffleMode !== 'none' ? ' · SHUFFLED' : ''}
          </div>
          <div className="w-full h-2.5 rounded-full bg-white/10 overflow-hidden mb-3.5 p-[1px]">
            <div
              className={`h-full rounded-full transition-all duration-75 ${
                strikeProgress < 0.35
                  ? 'bg-gradient-to-r from-rose-500 to-red-400'
                  : strikeProgress < 0.6
                    ? 'bg-gradient-to-r from-amber-400 to-orange-400'
                    : 'bg-gradient-to-r from-emerald-400 to-teal-300'
              }`}
              style={{ width: `${Math.round(strikeProgress * 100)}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {sequence.map((s, idx) => {
              const info = BASE_STRIKES.find((x) => x.key === s)!;
              const done = idx < stepIndex;
              const active = idx === stepIndex;
              return (
                <div
                  key={`${roundNum}-${idx}`}
                  className={`min-w-[54px] px-2.5 py-2 rounded-xl border-2 text-xs font-black transition-all duration-150 ${
                    done
                      ? 'bg-emerald-500/30 border-emerald-400 text-emerald-100 scale-95 opacity-60'
                      : active
                        ? `${info.color} ${info.glow} text-white scale-110 shadow-xl yy-pad-pulse`
                        : 'bg-white/10 border-white/20 text-white/70'
                  }`}
                >
                  {done ? 'OK' : info.label}
                </div>
              );
            })}
          </div>
        </div>

        <div
          className={`text-xs font-extrabold tracking-wide drop-shadow ${
            feedback === 'clear'
              ? 'text-emerald-300'
              : feedback === 'timeout' || feedback === 'miss'
                ? 'text-rose-300'
                : 'text-white/85'
          }`}
        >
          {feedback === 'clear'
            ? 'COMBO BONUS!'
            : feedback === 'timeout'
              ? `Too slow! -${lastPenalty} pts & combo reset`
              : feedback === 'miss'
                ? `Miss! -${lastPenalty} pts & combo reset`
                : `Next strike: ${BASE_STRIKES.find((x) => x.key === sequence[stepIndex])?.label}`}
        </div>
      </div>

      {/* Tactile Strike Pads */}
      <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-w-2xl w-full mx-auto pb-2">
        {pads.map((s, idx) => {
          const isTarget = s.key === expectedKey;
          const isPressed = pressedPad === s.key;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => handleStrike(s.key)}
              style={{ ['--yy-enter-delay' as string]: `${idx * 45}ms` }}
              className={`min-h-[66px] rounded-2xl border-2 ${s.color} text-white font-black text-base transition-all duration-100 cursor-pointer flex flex-col items-center justify-center shadow-lg hover:brightness-110 active:scale-95 yy-pad-enter ${
                isTarget ? `ring-2 ring-yellow-200/80 ${s.glow}` : 'opacity-90'
              } ${isPressed ? 'scale-95 brightness-125' : ''}`}
            >
              <span>{s.label}</span>
              <span className="text-[10px] font-mono-num opacity-85">{s.hotkey}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
