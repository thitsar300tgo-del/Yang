import { ArrowLeft, Minus, Plus, Volume2, VolumeX } from 'lucide-react';
import { formatMmk } from '../../data/catalog';
import type { MiniGameConfig } from '../../types/store';

export type GameThemeTone = 'crimson' | 'navy' | 'purple';

const TONE_MAP: Record<
  GameThemeTone,
  {
    headerBtn: string;
    statBox: string;
    betWrap: string;
    betBtn: string;
    betVal: string;
    chipActive: string;
    chipIdle: string;
  }
> = {
  crimson: {
    headerBtn: 'bg-red-950/70 border-amber-400/40 text-amber-100 hover:bg-red-900/70',
    statBox: 'bg-black/45 border-amber-400/35',
    betWrap: 'bg-black/40 border-amber-400/35',
    betBtn: 'bg-red-950/85 border-amber-400/40 text-amber-200 hover:bg-red-900/80',
    betVal: 'text-amber-200',
    chipActive: 'bg-amber-400 text-stone-950 border-amber-200',
    chipIdle: 'bg-red-950/55 border-amber-400/25 text-amber-100/80 hover:text-amber-100',
  },
  navy: {
    headerBtn: 'bg-slate-900/80 border-sky-400/35 text-sky-100 hover:bg-slate-800/80',
    statBox: 'bg-black/45 border-sky-400/30',
    betWrap: 'bg-black/40 border-sky-400/30',
    betBtn: 'bg-slate-900/90 border-sky-400/35 text-sky-200 hover:bg-slate-800',
    betVal: 'text-sky-100',
    chipActive: 'bg-sky-500 text-white border-sky-300',
    chipIdle: 'bg-slate-900/60 border-sky-400/20 text-sky-200/80 hover:text-white',
  },
  purple: {
    headerBtn: 'bg-purple-950/75 border-violet-400/35 text-purple-100 hover:bg-purple-900/75',
    statBox: 'bg-black/45 border-violet-400/30',
    betWrap: 'bg-black/40 border-violet-400/30',
    betBtn: 'bg-purple-950/90 border-violet-400/35 text-violet-100 hover:bg-purple-900',
    betVal: 'text-amber-200',
    chipActive: 'bg-violet-500 text-white border-violet-300',
    chipIdle: 'bg-purple-950/55 border-violet-400/20 text-purple-200/80 hover:text-white',
  },
};

interface GameStageHeaderProps {
  title: string;
  subtitle?: string;
  mode: 'live';
  muted: boolean;
  tone: GameThemeTone;
  onBack: () => void;
  onToggleMute: () => void;
}

export function GameStageHeader({
  title,
  subtitle,
  muted,
  tone,
  onBack,
  onToggleMute,
}: GameStageHeaderProps) {
  const s = TONE_MAP[tone];
  return (
    <div className="flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={onBack}
        className={`min-h-[36px] px-2.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer active:scale-95 transition-transform shrink-0 ${s.headerBtn}`}
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>နောက်သို့</span>
      </button>

      <div className="min-w-0 text-center">
        <div className="text-sm font-black tracking-wide text-white truncate">{title}</div>
        {subtitle && (
          <div className="text-[10px] text-white/65 truncate flex items-center justify-center gap-1.5">
            <span>{subtitle}</span>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onToggleMute}
        aria-label={muted ? 'Unmute sound' : 'Mute sound'}
        className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer active:scale-95 transition-transform shrink-0 ${s.headerBtn}`}
      >
        {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
      </button>
    </div>
  );
}

interface StatCell {
  label: string;
  value: string;
  accent?: string;
}

export function GameStatStrip({ stats, tone }: { stats: [StatCell, StatCell, StatCell]; tone: GameThemeTone }) {
  const s = TONE_MAP[tone];
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {stats.map((st, idx) => (
        <div key={idx} className={`rounded-xl border px-2 py-1.5 text-center ${s.statBox}`}>
          <div className="text-[10px] font-semibold text-white/65 truncate">{st.label}</div>
          <div
            className={`font-mono-num text-xs sm:text-[13px] font-extrabold truncate mt-0.5 ${
              st.accent || 'text-white'
            }`}
          >
            {st.value}
          </div>
        </div>
      ))}
    </div>
  );
}

interface BetBarProps {
  config: MiniGameConfig;
  stake: number;
  disabled?: boolean;
  tone?: GameThemeTone;
  onChangeStake: (next: number) => void;
}

const STEP_LIST = [500, 1000, 2000, 5000, 10_000, 25_000];

export function BetBar({ config, stake, disabled, tone = 'purple', onChangeStake }: BetBarProps) {
  const s = TONE_MAP[tone];
  const stepAmount = stake >= 10_000 ? 2500 : stake >= 5000 ? 1000 : 500;
  const clamp = (val: number) => Math.min(config.maxBetMmk, Math.max(config.minBetMmk, Math.round(val)));

  const chips = STEP_LIST.filter((v) => v >= config.minBetMmk && v <= config.maxBetMmk).slice(0, 4);
  const displayChips =
    chips.length >= 2
      ? chips
      : [config.minBetMmk, Math.min(config.maxBetMmk, config.minBetMmk * 2)];

  return (
    <div className="space-y-2">
      <div className={`rounded-xl border p-1.5 flex items-center gap-1.5 ${s.betWrap}`}>
        <button
          type="button"
          disabled={disabled || stake <= config.minBetMmk}
          onClick={() => onChangeStake(clamp(stake - stepAmount))}
          aria-label="Decrease bet"
          className={`w-10 h-10 rounded-lg border flex items-center justify-center cursor-pointer active:scale-95 transition-transform disabled:opacity-40 shrink-0 ${s.betBtn}`}
        >
          <Minus className="w-4 h-4 stroke-[2.75]" />
        </button>

        <div className="flex-1 min-w-0 text-center">
          <div className="text-[9px] uppercase tracking-wider text-white/55">
            လောင်းငွေ (MMK) · {formatMmk(config.minBetMmk)}–{formatMmk(config.maxBetMmk)}
          </div>
          <input
            type="number"
            inputMode="numeric"
            min={config.minBetMmk}
            max={config.maxBetMmk}
            disabled={disabled}
            value={stake}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v)) onChangeStake(Math.max(0, Math.round(v)));
            }}
            onBlur={() => onChangeStake(clamp(stake || config.minBetMmk))}
            aria-label="Bet amount in MMK"
            className={`w-full bg-transparent text-center font-mono-num text-base font-black focus:outline-none ${s.betVal}`}
          />
        </div>

        <button
          type="button"
          disabled={disabled || stake >= config.maxBetMmk}
          onClick={() => onChangeStake(clamp(stake + stepAmount))}
          aria-label="Increase bet"
          className={`w-10 h-10 rounded-lg border flex items-center justify-center cursor-pointer active:scale-95 transition-transform disabled:opacity-40 shrink-0 ${s.betBtn}`}
        >
          <Plus className="w-4 h-4 stroke-[2.75]" />
        </button>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {displayChips.map((amt) => (
          <button
            key={amt}
            type="button"
            disabled={disabled}
            onClick={() => onChangeStake(amt)}
            className={`min-h-[32px] rounded-lg border text-[11px] font-mono-num font-bold cursor-pointer transition-colors disabled:opacity-40 ${
              stake === amt ? s.chipActive : s.chipIdle
            }`}
          >
            {formatMmk(amt)}
          </button>
        ))}
      </div>
    </div>
  );
}
