import type { GameRewardTier, MiniGameConfig, MiniGameId } from '../../types/store';

export type ArcadeGamePhase = 'TITLE_MENU' | 'STARTING' | 'PLAYING' | 'SUBMITTING' | 'GAME_OVER';

export interface ArcadeSessionResult {
  sessionId: string;
  gameId: MiniGameId;
  score: number;
  tier: GameRewardTier;
  rewardMmk: number;
  walletBalance: number;
  ticketBalance: number;
  duplicate?: boolean;
  error?: string;
}

export interface PlayableGameProps {
  config: MiniGameConfig;
  artworkUrl: string;
  walletBalance: number;
  ticketBalance: number;
  isLoggedIn: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onBack: () => void;
  onRequireLogin: () => void;
  onBuyTicketsClick: () => void;
  onStartSession: (gameId: MiniGameId) => Promise<{
    ok: boolean;
    sessionId?: string;
    ticketBalance?: number;
    walletBalance?: number;
    error?: string;
  }>;
  onCompleteSession: (sessionId: string, score: number) => Promise<{
    ok: boolean;
    result?: ArcadeSessionResult;
    error?: string;
  }>;
  onNotify: (msg: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
}

export interface InternalGameEngineProps {
  sessionId: string;
  config: MiniGameConfig;
  onFinish: (finalScore: number) => void;
}
