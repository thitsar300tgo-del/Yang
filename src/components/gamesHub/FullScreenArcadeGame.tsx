import { useCallback, useEffect, useRef, useState } from 'react';
import { MINI_GAME_ARTWORK } from './gameArtwork';
import { DiamondRainCatchEngine } from './DiamondRainCatchGame';
import { GameShell } from './GameShell';
import { HeroMemoryMatchEngine } from './HeroMemoryMatchGame';
import { LanternSkyRunnerEngine } from './LanternSkyRunnerGame';
import { LethweiComboClashEngine } from './LethweiComboClashGame';
import { ThingyanSplashBattleEngine } from './ThingyanSplashBattleGame';
import type { ArcadeGamePhase, ArcadeSessionResult, PlayableGameProps } from './gameTypes';

export function FullScreenArcadeGame({
  config,
  artworkUrl,
  walletBalance,
  ticketBalance,
  isLoggedIn,
  muted,
  onToggleMute,
  onBack,
  onRequireLogin,
  onBuyTicketsClick,
  onStartSession,
  onCompleteSession,
  onNotify,
}: PlayableGameProps) {
  const [phase, setPhase] = useState<ArcadeGamePhase>('TITLE_MENU');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [lastScore, setLastScore] = useState(0);
  const [result, setResult] = useState<ArcadeSessionResult | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const startingRef = useRef(false);
  const submittingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleStartPlay = useCallback(async () => {
    if (startingRef.current) return;
    if (!isLoggedIn) {
      onRequireLogin();
      return;
    }
    startingRef.current = true;
    setStartError(null);
    setSubmitError(null);
    setResult(null);
    setLastScore(0);
    setPhase('STARTING');
    try {
      const res = await onStartSession(config.id);
      if (!mountedRef.current) return;
      if (!res.ok || !res.sessionId) {
        setStartError(res.error || 'Could not start game session.');
        setPhase('TITLE_MENU');
        onNotify(res.error || 'Could not start game session.', 'error');
        return;
      }
      setSessionId(res.sessionId);
      setPhase('PLAYING');
    } catch (err) {
      if (!mountedRef.current) return;
      const msg = err instanceof Error ? err.message : 'Failed to start session.';
      setStartError(msg);
      setPhase('TITLE_MENU');
      onNotify(msg, 'error');
    } finally {
      startingRef.current = false;
    }
  }, [config.id, isLoggedIn, onNotify, onRequireLogin, onStartSession]);

  const submitScore = useCallback(
    async (sid: string, score: number) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setSubmitError(null);
      setPhase('SUBMITTING');
      try {
        const res = await onCompleteSession(sid, score);
        if (!mountedRef.current) return;
        if (!res.ok || !res.result) {
          setSubmitError(res.error || 'Could not verify score with server.');
          setPhase('GAME_OVER');
          onNotify(res.error || 'Reward claim failed.', 'error');
          return;
        }
        setResult(res.result);
        setPhase('GAME_OVER');
        if (res.result.rewardMmk > 0 && !res.result.duplicate) {
          onNotify(
            `${res.result.tier.toUpperCase()} tier! +${res.result.rewardMmk} MMK credited.`,
            'success',
          );
        }
      } catch (err) {
        if (!mountedRef.current) return;
        const msg = err instanceof Error ? err.message : 'Reward claim error.';
        setSubmitError(msg);
        setPhase('GAME_OVER');
        onNotify(msg, 'error');
      } finally {
        submittingRef.current = false;
      }
    },
    [onCompleteSession, onNotify],
  );

  const handleEngineFinish = useCallback(
    (finalScore: number) => {
      const clean = Math.max(0, Math.round(finalScore));
      setLastScore(clean);
      if (sessionId) {
        void submitScore(sessionId, clean);
      } else {
        setPhase('GAME_OVER');
      }
    },
    [sessionId, submitScore],
  );

  const handleRetrySubmit = useCallback(() => {
    if (sessionId) {
      void submitScore(sessionId, lastScore);
    }
  }, [lastScore, sessionId, submitScore]);

  const resolvedArt = artworkUrl || MINI_GAME_ARTWORK[config.id];

  const renderEngine = () => {
    if (!sessionId) return null;
    const key = sessionId;
    switch (config.id) {
      case 'diamondRainCatch':
        return (
          <DiamondRainCatchEngine
            key={key}
            sessionId={sessionId}
            config={config}
            onFinish={handleEngineFinish}
          />
        );
      case 'lanternSkyRunner':
        return (
          <LanternSkyRunnerEngine
            key={key}
            sessionId={sessionId}
            config={config}
            onFinish={handleEngineFinish}
          />
        );
      case 'lethweiComboClash':
        return (
          <LethweiComboClashEngine
            key={key}
            sessionId={sessionId}
            config={config}
            onFinish={handleEngineFinish}
          />
        );
      case 'thingyanSplashBattle':
        return (
          <ThingyanSplashBattleEngine
            key={key}
            sessionId={sessionId}
            config={config}
            onFinish={handleEngineFinish}
          />
        );
      case 'heroMemoryMatch':
        return (
          <HeroMemoryMatchEngine
            key={key}
            sessionId={sessionId}
            config={config}
            onFinish={handleEngineFinish}
          />
        );
      default:
        return null;
    }
  };

  return (
    <GameShell
      config={config}
      artworkUrl={resolvedArt}
      phase={phase}
      walletBalance={walletBalance}
      ticketBalance={ticketBalance}
      isLoggedIn={isLoggedIn}
      muted={muted}
      startError={startError}
      submitError={submitError}
      result={result}
      lastScore={lastScore}
      onToggleMute={onToggleMute}
      onBack={onBack}
      onStartPlay={handleStartPlay}
      onRetrySubmit={handleRetrySubmit}
      onBuyTickets={onBuyTicketsClick}
      onRequireLogin={onRequireLogin}
    >
      {renderEngine()}
    </GameShell>
  );
}
