import type { MiniGameConfig, MiniGameId } from '../../types/store';

export interface MiniGameRoundPayload {
  gameId: MiniGameId;
  stakeMmk: number;
  rawMultiplier: number;
  isJackpot?: boolean;
  roundId?: string;
  summary: string;
}

export interface MiniGameSettlement {
  ok: boolean;
  appliedMultiplier: number;
  payoutMmk: number;
  bonusMmk: number;
  jackpotWonMmk: number;
  capped: boolean;
}

export interface MiniGamePanelProps {
  config: MiniGameConfig;
  mode: 'live';
  balance: number;
  muted: boolean;
  onToggleMute: () => void;
  onBack: () => void;
  onReserveStake: (gameId: MiniGameId, stakeMmk: number) => { ok: boolean; error?: string };
  onSettleRound: (payload: MiniGameRoundPayload) => MiniGameSettlement;
  onNotify: (message: string, tone?: 'info' | 'success' | 'warn' | 'error') => void;
}
