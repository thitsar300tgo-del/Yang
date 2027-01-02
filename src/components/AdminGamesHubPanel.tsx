import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Disc3,
  Gamepad2,
  Infinity as InfinityIcon,
  Loader2,
  MinusCircle,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Ticket,
} from 'lucide-react';
import { formatMmk } from '../data/catalog';
import type {
  ActiveMiniGameId,
  GamesHubSettings,
  HubSpinHistoryRecord,
  HubSpinSegment,
  SpinChanceAccountSummary,
  SpinChanceGrantRecord,
} from '../types/store';
import {
  GAME_REWARD_AMOUNTS,
  GAME_TICKET_PACKS,
  MAX_GAME_REWARD_MMK,
  MINI_GAME_ORDER,
  TICKET_PRICE_MMK,
  createDefaultGamesHubSettings,
  sanitizeGamesHubSettings,
} from '../utils/gamesHub';
import { HUB_SPIN_EV_SUMMARY, HUB_SPIN_SEGMENTS } from '../utils/spinWheel';

interface AdminGamesHubPanelProps {
  settings?: GamesHubSettings;
  onSaveSettings: (next: GamesHubSettings) => void;
  onFetchSpinChancesOverview?: (search?: string) => Promise<{
    ok: boolean;
    todayKey?: string;
    accounts?: SpinChanceAccountSummary[];
    totalAccounts?: number;
    grants?: SpinChanceGrantRecord[];
    spins?: HubSpinHistoryRecord[];
    segments?: HubSpinSegment[];
    evSummary?: {
      ticketPriceMmk: number;
      maxPrizeMmk: number;
      directCashEvMmk: number;
      effectiveCashRtpMmk: number;
      hitRatePercent: number;
    };
    error?: string;
  }>;
  onAdjustSpinChance?: (params: {
    targetUserId: string;
    delta: number;
    reason?: string;
    requestId: string;
  }) => Promise<{
    ok: boolean;
    duplicate?: boolean;
    targetAccount?: SpinChanceAccountSummary;
    grant?: SpinChanceGrantRecord;
    error?: string;
  }>;
  onResetUserSpinsToday?: (targetUserId: string) => Promise<{
    ok: boolean;
    message?: string;
    error?: string;
  }>;
  onOpenLuckySpinTab?: () => void;
  onNotify: (msg: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
}

const QUICK_GRANT_AMOUNTS = [1, 3, 5, 10] as const;

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso || '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminGamesHubPanel({
  settings,
  onSaveSettings,
  onFetchSpinChancesOverview,
  onAdjustSpinChance,
  onResetUserSpinsToday,
  onOpenLuckySpinTab,
  onNotify,
}: AdminGamesHubPanelProps) {
  const [draft, setDraft] = useState<GamesHubSettings>(() =>
    sanitizeGamesHubSettings(settings || createDefaultGamesHubSettings()),
  );
  const [isDirty, setIsDirty] = useState(false);

  // Lucky Spin Daily Controls & Audit state
  const [searchInput, setSearchInput] = useState('');
  const [todayKey, setTodayKey] = useState('');
  const [isLoadingOverview, setIsLoadingOverview] = useState(false);
  const [isResettingUser, setIsResettingUser] = useState(false);
  const [confirmResetUserId, setConfirmResetUserId] = useState<string | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<SpinChanceAccountSummary[]>([]);
  const [totalAccounts, setTotalAccounts] = useState(0);
  const [grants, setGrants] = useState<SpinChanceGrantRecord[]>([]);
  const [recentSpins, setRecentSpins] = useState<HubSpinHistoryRecord[]>([]);
  const [spinSegments, setSpinSegments] = useState<HubSpinSegment[]>(HUB_SPIN_SEGMENTS);
  const [evSummary, setEvSummary] = useState<{
    ticketPriceMmk: number;
    maxPrizeMmk: number;
    directCashEvMmk: number;
    effectiveCashRtpMmk: number;
    hitRatePercent: number;
  }>(HUB_SPIN_EV_SUMMARY);

  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [adjustMode, setAdjustMode] = useState<'grant' | 'revoke'>('grant');
  const [amountInput, setAmountInput] = useState('1');
  const [reasonInput, setReasonInput] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState<{
    target: SpinChanceAccountSummary;
    delta: number;
    afterBalance: number;
    reason: string;
    requestId: string;
  } | null>(null);
  const [isSubmittingAdjust, setIsSubmittingAdjust] = useState(false);
  const [adjustFeedback, setAdjustFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const adjustLockRef = useRef(false);
  const resetLockRef = useRef(false);

  useEffect(() => {
    if (!isDirty && settings) {
      setDraft(sanitizeGamesHubSettings(settings));
    }
  }, [settings, isDirty]);

  const loadSpinOverview = useCallback(
    async (query = '') => {
      if (!onFetchSpinChancesOverview) return;
      setIsLoadingOverview(true);
      setOverviewError(null);
      try {
        const res = await onFetchSpinChancesOverview(query);
        if (!res.ok) {
          setOverviewError(res.error || 'Could not load Spin Chances overview.');
          return;
        }
        const nextAccounts = Array.isArray(res.accounts) ? res.accounts : [];
        if (res.todayKey) setTodayKey(res.todayKey);
        setAccounts(nextAccounts);
        setTotalAccounts(
          typeof res.totalAccounts === 'number' ? res.totalAccounts : nextAccounts.length,
        );
        setGrants(Array.isArray(res.grants) ? res.grants : []);
        setRecentSpins(Array.isArray(res.spins) ? res.spins : []);
        if (Array.isArray(res.segments) && res.segments.length > 0) {
          setSpinSegments(res.segments);
        }
        if (res.evSummary) {
          setEvSummary(res.evSummary);
        }
        setSelectedUserId((prev) => {
          if (prev && nextAccounts.some((a) => a.userId === prev)) return prev;
          return nextAccounts[0]?.userId || '';
        });
      } catch (err) {
        setOverviewError(
          err instanceof Error ? err.message : 'Failed to load Spin Chances data.',
        );
      } finally {
        setIsLoadingOverview(false);
      }
    },
    [onFetchSpinChancesOverview],
  );

  useEffect(() => {
    void loadSpinOverview('');
  }, [loadSpinOverview]);

  const toggleGame = (id: ActiveMiniGameId) => {
    setDraft((prev) => ({
      ...prev,
      games: {
        ...prev.games,
        [id]: {
          ...prev.games[id],
          enabled: !prev.games[id].enabled,
        },
      },
    }));
    setIsDirty(true);
  };

  const handleSave = () => {
    const cleaned = sanitizeGamesHubSettings({
      ...draft,
      updatedAt: new Date().toISOString(),
    });
    setDraft(cleaned);
    onSaveSettings(cleaned);
    setIsDirty(false);
    onNotify('Games Hub (5 games) settings saved.', 'success');
  };

  const handleResetAll = () => {
    setDraft(createDefaultGamesHubSettings());
    setIsDirty(true);
    onNotify('Reset to defaults. Click Save to apply.', 'info');
  };

  const selectedAccount = accounts.find((a) => a.userId === selectedUserId) || null;
  const parsedQty = Math.floor(Number(amountInput));
  const isValidQty = Number.isFinite(parsedQty) && parsedQty >= 1 && parsedQty <= 100;
  const signedDelta = isValidQty ? (adjustMode === 'grant' ? parsedQty : -parsedQty) : 0;

  const handleOpenConfirm = () => {
    setAdjustFeedback(null);
    if (!selectedAccount) {
      setAdjustFeedback({ tone: 'error', text: 'Select a customer account first.' });
      return;
    }
    if (!isValidQty) {
      setAdjustFeedback({
        tone: 'error',
        text: 'Enter a whole number between 1 and 100.',
      });
      return;
    }
    const currentBonus =
      typeof selectedAccount.adminBonusSpinsToday === 'number'
        ? selectedAccount.adminBonusSpinsToday
        : selectedAccount.spinChanceBalance;
    const projected = currentBonus + signedDelta;
    if (projected < 0) {
      setAdjustFeedback({
        tone: 'error',
        text: `Cannot revoke ${parsedQty}: account only has ${currentBonus} bonus spin(s) today.`,
      });
      return;
    }
    setPendingConfirm({
      target: selectedAccount,
      delta: signedDelta,
      afterBalance: projected,
      reason: reasonInput.trim(),
      requestId: `adm_sp_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
    });
  };

  const handleConfirmAdjustment = async () => {
    if (!pendingConfirm || !onAdjustSpinChance || isSubmittingAdjust || adjustLockRef.current) return;
    adjustLockRef.current = true;
    setIsSubmittingAdjust(true);
    setAdjustFeedback(null);
    try {
      const res = await onAdjustSpinChance({
        targetUserId: pendingConfirm.target.userId,
        delta: pendingConfirm.delta,
        reason: pendingConfirm.reason || undefined,
        requestId: pendingConfirm.requestId,
      });
      if (!res.ok) {
        const msg = res.error || 'Could not update Spin Chances.';
        setAdjustFeedback({ tone: 'error', text: msg });
        return;
      }

      if (res.targetAccount) {
        const updated = res.targetAccount;
        setAccounts((prev) =>
          prev.map((a) => (a.userId === updated.userId ? updated : a)),
        );
      }
      if (res.grant && !res.duplicate) {
        const rec = res.grant;
        setGrants((prev) => [rec, ...prev.filter((g) => g.id !== rec.id)].slice(0, 60));
      }

      const verb = pendingConfirm.delta > 0 ? 'Granted' : 'Revoked';
      const msg = `${verb} ${Math.abs(pendingConfirm.delta)} bonus spin(s) today for ${
        pendingConfirm.target.name ||
        pendingConfirm.target.phone ||
        pendingConfirm.target.email ||
        pendingConfirm.target.userId
      }. Bonus today: ${res.targetAccount?.adminBonusSpinsToday ?? pendingConfirm.afterBalance}.`;
      setAdjustFeedback({ tone: 'success', text: msg });
      onNotify(msg, 'success');
      setPendingConfirm(null);
      setReasonInput('');
      void loadSpinOverview(searchInput.trim());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bonus spin adjustment failed.';
      setAdjustFeedback({ tone: 'error', text: msg });
    } finally {
      adjustLockRef.current = false;
      setIsSubmittingAdjust(false);
    }
  };

  const handleResetSelectedUserToday = async () => {
    if (!selectedAccount || !onResetUserSpinsToday || isResettingUser || resetLockRef.current) return;
    resetLockRef.current = true;
    setIsResettingUser(true);
    setAdjustFeedback(null);
    try {
      const res = await onResetUserSpinsToday(selectedAccount.userId);
      if (!res.ok) {
        const msg = res.error || 'Could not reset user spins today.';
        setAdjustFeedback({ tone: 'error', text: msg });
        return;
      }
      const msg =
        res.message ||
        `Reset today's used spins for ${
          selectedAccount.name ||
          selectedAccount.phone ||
          selectedAccount.email ||
          selectedAccount.userId
        }.`;
      setAdjustFeedback({ tone: 'success', text: msg });
      onNotify(msg, 'success');
      setConfirmResetUserId(null);
      void loadSpinOverview(searchInput.trim());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to reset user spins.';
      setAdjustFeedback({ tone: 'error', text: msg });
    } finally {
      resetLockRef.current = false;
      setIsResettingUser(false);
    }
  };

  const totalSpinWeight = Math.max(
    1,
    spinSegments.reduce((sum, s) => sum + Math.max(0, Number(s.weight) || 0), 0),
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-extrabold text-[var(--ink-main)]">
            <Gamepad2 className="w-4 h-4 text-[var(--theme-accent-text)] shrink-0" />
            <span>Games Hub Controls (5 Games)</span>
          </div>
          <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
            Spin Wheel · Diamond Rain Catch · Lantern Sky Runner · Lethwei Combo Clash · Thingyan Splash Battle
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetAll}
            className="min-h-[36px] px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[11px] font-bold text-[var(--ink-main)] inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Defaults
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="min-h-[36px] px-3.5 rounded-lg bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Save
          </button>
        </div>
      </div>

      {/* LUCKY SPIN DAILY USER CONTROLS & AUDIT TOOL */}
      <div className="bg-[var(--bg-surface)] border-2 border-[var(--theme-accent-bg)] rounded-2xl p-3.5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-black text-[var(--ink-main)] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[var(--theme-accent-text)] shrink-0" />
              <span>Lucky Spin Daily Controls — Grant, Reset &amp; Audit</span>
            </div>
            <p className="text-[11px] text-[var(--ink-muted)]">
              Grant/revoke today&apos;s bonus spins (1–100) or reset a user&apos;s used spins for today{todayKey ? ` (${todayKey} MMT)` : ''}.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenLuckySpinTab && (
              <button
                type="button"
                onClick={onOpenLuckySpinTab}
                className="min-h-[34px] px-3 rounded-lg bg-amber-500 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Disc3 className="w-3.5 h-3.5" />
                Tiers &amp; Prizes
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadSpinOverview(searchInput.trim())}
              disabled={isLoadingOverview}
              className="min-h-[34px] px-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-soft)] text-[11px] font-bold text-[var(--ink-main)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingOverview ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadSpinOverview(searchInput.trim());
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, email, phone, or userId..."
              className="w-full min-h-[38px] pl-9 pr-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-bg)]"
            />
          </div>
          <button
            type="submit"
            disabled={isLoadingOverview}
            className="min-h-[38px] px-4 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-extrabold cursor-pointer disabled:opacity-50"
          >
            Search ({totalAccounts})
          </button>
        </form>

        {overviewError && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
            {overviewError}
          </div>
        )}

        {/* Customer Accounts List */}
        <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] divide-y divide-[var(--border-soft)] max-h-[220px] overflow-y-auto">
          {accounts.length === 0 ? (
            <div className="p-3 text-xs text-[var(--ink-muted)] text-center">
              {isLoadingOverview ? 'Loading customer accounts...' : 'No matching customer accounts found.'}
            </div>
          ) : (
            accounts.map((acc) => {
              const isSelected = acc.userId === selectedUserId;
              return (
                <div
                  key={acc.userId}
                  className={`p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                    isSelected ? 'bg-[var(--theme-accent-bg)]/10' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-[var(--ink-main)] truncate">
                      {acc.name || 'Customer'}
                    </div>
                    <div className="text-[11px] text-[var(--ink-muted)] truncate">
                      {[acc.phone, acc.email, acc.userId].filter(Boolean).join(' · ')}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right font-mono-num">
                      <div className="text-xs font-black text-[var(--theme-accent-text)]">
                        {acc.remainingSpinsToday ?? acc.spinChanceBalance} left today
                      </div>
                      <div className="text-[10px] text-[var(--ink-muted)]">
                        Dep {formatMmk(acc.todayApprovedDepositMmk ?? 0)} · E:{acc.earnedSpinsToday ?? 0} B:{acc.adminBonusSpinsToday ?? 0} U:{acc.spinsUsedToday ?? 0}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedUserId(acc.userId);
                        setPendingConfirm(null);
                        setConfirmResetUserId(null);
                        setAdjustFeedback(null);
                      }}
                      className={`min-h-[32px] px-3 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)]'
                          : 'bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[var(--ink-main)]'
                      }`}
                    >
                      {isSelected ? 'Selected' : 'Select'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Grant / Revoke & Reset Today Form */}
        {selectedAccount && (
          <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="text-[var(--ink-muted)]">Target Account: </span>
                <span className="font-black text-[var(--ink-main)]">
                  {selectedAccount.name || selectedAccount.phone || selectedAccount.email || selectedAccount.userId}
                </span>
              </div>
              <span className="font-mono-num font-black text-[var(--theme-accent-text)]">
                Remaining today: {selectedAccount.remainingSpinsToday ?? selectedAccount.spinChanceBalance}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-[11px]">
              <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] px-2.5 py-1.5">
                <div className="text-[10px] text-[var(--ink-muted)]">Today Deposit</div>
                <div className="font-mono-num font-black text-[var(--ink-main)]">
                  {formatMmk(selectedAccount.todayApprovedDepositMmk ?? 0)}
                </div>
              </div>
              <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] px-2.5 py-1.5">
                <div className="text-[10px] text-[var(--ink-muted)]">Earned</div>
                <div className="font-mono-num font-black text-emerald-700">
                  {selectedAccount.earnedSpinsToday ?? 0}
                </div>
              </div>
              <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] px-2.5 py-1.5">
                <div className="text-[10px] text-[var(--ink-muted)]">Admin Bonus</div>
                <div className="font-mono-num font-black text-amber-700">
                  {selectedAccount.adminBonusSpinsToday ?? selectedAccount.spinChanceBalance}
                </div>
              </div>
              <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] px-2.5 py-1.5">
                <div className="text-[10px] text-[var(--ink-muted)]">Used Today</div>
                <div className="font-mono-num font-black text-[var(--ink-main)]">
                  {selectedAccount.spinsUsedToday ?? 0}
                </div>
              </div>
              <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] px-2.5 py-1.5">
                <div className="text-[10px] text-[var(--ink-muted)]">Max / Day</div>
                <div className="font-mono-num font-black text-[var(--ink-main)]">
                  {selectedAccount.maxSpinsPerDay ?? 5}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAdjustMode('grant');
                    setPendingConfirm(null);
                  }}
                  className={`min-h-[38px] rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer ${
                    adjustMode === 'grant'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[var(--ink-main)]'
                  }`}
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  Grant
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdjustMode('revoke');
                    setPendingConfirm(null);
                  }}
                  className={`min-h-[38px] rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer ${
                    adjustMode === 'revoke'
                      ? 'bg-rose-600 text-white'
                      : 'bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[var(--ink-main)]'
                  }`}
                >
                  <MinusCircle className="w-3.5 h-3.5" />
                  Revoke
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  value={amountInput}
                  onChange={(e) => {
                    setAmountInput(e.target.value);
                    setPendingConfirm(null);
                  }}
                  aria-label="Bonus spins quantity"
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-xs font-mono-num font-bold text-[var(--ink-main)] outline-none"
                />
                <div className="flex items-center gap-1 shrink-0">
                  {QUICK_GRANT_AMOUNTS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => {
                        setAmountInput(String(amt));
                        setPendingConfirm(null);
                      }}
                      className="min-h-[34px] px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[11px] font-mono-num font-bold text-[var(--ink-main)] cursor-pointer"
                    >
                      {amt}
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="text"
                maxLength={140}
                value={reasonInput}
                onChange={(e) => {
                  setReasonInput(e.target.value);
                  setPendingConfirm(null);
                }}
                placeholder="Reason / note (optional)"
                className="w-full min-h-[38px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-xs text-[var(--ink-main)] outline-none"
              />
            </div>

            {!pendingConfirm ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenConfirm}
                  disabled={isSubmittingAdjust || !onAdjustSpinChance}
                  className="min-h-[40px] px-4 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    Review {adjustMode === 'grant' ? `+${parsedQty || 0}` : `-${parsedQty || 0}`} Bonus Spins Today
                  </span>
                </button>

                {onResetUserSpinsToday &&
                  (confirmResetUserId === selectedAccount.userId ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleResetSelectedUserToday()}
                        disabled={isResettingUser}
                        className="min-h-[40px] px-3.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {isResettingUser && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Confirm Reset Today
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetUserId(null)}
                        disabled={isResettingUser}
                        className="min-h-[40px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-xs font-bold text-[var(--ink-main)] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmResetUserId(selectedAccount.userId)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[var(--bg-surface)] border border-rose-300 text-rose-700 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer hover:bg-rose-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset Today&apos;s Spins
                    </button>
                  ))}
              </div>
            ) : (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 space-y-2.5 text-xs text-amber-950">
                <div className="font-extrabold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-amber-700" />
                  <span>Confirm Bonus Spins Adjustment (Today)</span>
                </div>
                <div className="text-[11px] space-y-0.5 font-mono-num">
                  <div>
                    Customer:{' '}
                    <strong>
                      {pendingConfirm.target.name ||
                        pendingConfirm.target.phone ||
                        pendingConfirm.target.email ||
                        pendingConfirm.target.userId}
                    </strong>
                  </div>
                  <div>
                    Change: <strong>{pendingConfirm.delta > 0 ? `+${pendingConfirm.delta}` : pendingConfirm.delta}</strong>{' '}
                    ({pendingConfirm.target.adminBonusSpinsToday ?? pendingConfirm.target.spinChanceBalance} → {pendingConfirm.afterBalance} bonus today)
                  </div>
                  {pendingConfirm.reason && <div>Note: {pendingConfirm.reason}</div>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleConfirmAdjustment()}
                    disabled={isSubmittingAdjust}
                    className={`min-h-[36px] px-4 rounded-lg text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                      pendingConfirm.delta > 0 ? 'bg-emerald-600' : 'bg-rose-600'
                    }`}
                  >
                    {isSubmittingAdjust && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Confirm &amp; Apply</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingConfirm(null)}
                    disabled={isSubmittingAdjust}
                    className="min-h-[36px] px-3 rounded-lg bg-white border border-amber-300 text-amber-900 text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {adjustFeedback && (
              <div
                className={`rounded-xl border px-3 py-2 text-xs font-semibold flex items-center gap-1.5 ${
                  adjustFeedback.tone === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                {adjustFeedback.tone === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                <span>{adjustFeedback.text}</span>
              </div>
            )}
          </div>
        )}

        {/* Lucky Spin Odds Summary */}
        <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-[var(--ink-main)] inline-flex items-center gap-1.5">
              <Disc3 className="w-4 h-4 text-[var(--theme-accent-text)]" />
              Lucky Spin Server Odds (6 Prizes)
            </span>
            <span className="text-[11px] font-mono-num text-[var(--ink-muted)]">
              Max Prize {formatMmk(evSummary.maxPrizeMmk)} · Recharge 10k=1, 30k=3, 50k=5 (Max 5/day)
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
            {spinSegments.map((seg) => (
              <div
                key={seg.id}
                className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] px-2 py-1.5 text-[11px]"
              >
                <div className="font-bold text-[var(--ink-main)] truncate">{seg.label}</div>
                <div className="font-mono-num text-[var(--theme-accent-text)] font-black">
                  {((seg.weight / totalSpinWeight) * 100).toFixed(1)}%
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Audit Log + Recent Spin Results */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] p-3 space-y-2">
            <div className="text-xs font-extrabold text-[var(--ink-main)] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[var(--theme-accent-text)]" />
              <span>Spin Chance Grant Audit Log ({grants.length})</span>
            </div>
            <div className="divide-y divide-[var(--border-soft)] max-h-[210px] overflow-y-auto">
              {grants.length === 0 ? (
                <div className="py-3 text-[11px] text-[var(--ink-muted)]">
                  No Spin Chance grants or revocations recorded yet.
                </div>
              ) : (
                grants.slice(0, 25).map((g) => (
                  <div key={g.id} className="py-2 flex items-center justify-between gap-2 text-[11px]">
                    <div className="min-w-0">
                      <div className="font-bold text-[var(--ink-main)] truncate">
                        {g.targetName || g.targetPhone || g.targetEmail || g.targetUserId}
                      </div>
                      <div className="text-[10px] text-[var(--ink-muted)] truncate">
                        {g.balanceBefore} → {g.balanceAfter}
                        {g.reason ? ` · ${g.reason}` : ''}
                        {' · '}
                        {formatShortDate(g.createdAt)}
                      </div>
                    </div>
                    <span
                      className={`font-mono-num font-black shrink-0 ${
                        g.delta > 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {g.delta > 0 ? `+${g.delta}` : g.delta}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] p-3 space-y-2">
            <div className="text-xs font-extrabold text-[var(--ink-main)] flex items-center gap-1.5">
              <Disc3 className="w-3.5 h-3.5 text-amber-600" />
              <span>Recent Customer Spin Results ({recentSpins.length})</span>
            </div>
            <div className="divide-y divide-[var(--border-soft)] max-h-[210px] overflow-y-auto">
              {recentSpins.length === 0 ? (
                <div className="py-3 text-[11px] text-[var(--ink-muted)]">
                  No Spin Wheel plays recorded yet.
                </div>
              ) : (
                recentSpins.slice(0, 25).map((sp) => (
                  <div key={sp.id} className="py-2 flex items-center justify-between gap-2 text-[11px]">
                    <div className="min-w-0">
                      <div className="font-bold text-[var(--ink-main)] truncate">
                        {sp.userId} · {sp.segmentLabel}
                      </div>
                      <div className="text-[10px] text-[var(--ink-muted)]">
                        {sp.entryType === 'recharge_spin'
                          ? 'Recharge Spin'
                          : sp.entryType === 'admin_spin'
                            ? 'Admin Bonus'
                            : sp.entryType === 'lucky_spin'
                              ? 'Lucky Spin'
                              : sp.entryType === 'spin_chance'
                                ? 'Spin Chance'
                                : 'Ticket'}{' '}
                        · {formatShortDate(sp.createdAt)}
                      </div>
                    </div>
                    <span className="font-mono-num font-black shrink-0 text-[var(--ink-main)]">
                      {sp.rewardMmk > 0
                        ? `+${sp.rewardMmk} MMK`
                        : sp.ticketsAwarded > 0
                          ? `+${sp.ticketsAwarded} Ticket`
                          : sp.chancesAwarded > 0
                            ? `+${sp.chancesAwarded} Spin`
                            : '0 MMK'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Locked Server Rules Summary */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 space-y-2.5">
        <div className="text-xs font-extrabold text-[var(--ink-main)] flex items-center gap-1.5">
          <Ticket className="w-4 h-4 text-amber-600" />
          <span>Arcade Games Pricing &amp; Reward Rules (4 Ticket Games)</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          {GAME_TICKET_PACKS.map((p) => (
            <div
              key={p.id}
              className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-3 py-2 flex items-center justify-between"
            >
              <span className="font-bold text-[var(--ink-main)]">{p.label}</span>
              <span className="font-mono-num font-black text-[var(--theme-accent-text)]">
                {formatMmk(p.priceMmk)}
              </span>
            </div>
          ))}
        </div>
        <div className="text-[11px] text-[var(--ink-muted)] flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>Play cost: 1 ticket ({TICKET_PRICE_MMK} MMK)</span>
          <span>·</span>
          <span>
            Arcade tiers: {GAME_REWARD_AMOUNTS.bronze} / {GAME_REWARD_AMOUNTS.silver} / {GAME_REWARD_AMOUNTS.gold} MMK (Hard max {MAX_GAME_REWARD_MMK} MMK)
          </span>
          <span>·</span>
          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
            <InfinityIcon className="w-3.5 h-3.5" />
            Unlimited plays
          </span>
        </div>
      </div>

      {/* Master Toggle */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 flex items-center justify-between gap-3">
        <div>
          <div className="text-xs font-extrabold text-[var(--ink-main)]">
            Master Games Hub Switch
          </div>
          <div className="text-[11px] text-[var(--ink-muted)]">
            Enable or temporarily pause all 5 Games Hub games
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setDraft((prev) => ({ ...prev, globalEnabled: !prev.globalEnabled }));
            setIsDirty(true);
          }}
          className={`min-h-[36px] px-4 rounded-xl text-xs font-extrabold cursor-pointer ${
            draft.globalEnabled ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
          }`}
        >
          {draft.globalEnabled ? 'Enabled' : 'Paused'}
        </button>
      </div>

      {/* Per-Game Toggle List (Exact 5 Active Games) */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl divide-y divide-[var(--border-soft)]">
        {MINI_GAME_ORDER.map((id) => {
          const g = draft.games[id];
          const isSpinWheel = id === 'spinWheel';
          return (
            <div key={id} className="p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-[var(--ink-main)]">
                  {g.name} — {g.myanmarName}
                </div>
                <div className="text-[11px] text-[var(--ink-muted)] font-mono-num">
                  {isSpinWheel
                    ? 'Lucky Spin · Recharge Tiers: 10k=1, 30k=3, 50k=5 (Max 5/day, MMT reset) · Prizes: 100 / 500 / 1,000 / 5,000 / 10,000 / 50,000 MMK'
                    : `Bronze ${g.tierThresholds.bronze.toLocaleString()}+ (${GAME_REWARD_AMOUNTS.bronze.toLocaleString()}) · Silver ${g.tierThresholds.silver.toLocaleString()}+ (${GAME_REWARD_AMOUNTS.silver.toLocaleString()}) · Gold ${g.tierThresholds.gold.toLocaleString()}+ (${GAME_REWARD_AMOUNTS.gold.toLocaleString()} MMK)`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => toggleGame(id)}
                className={`min-h-[34px] px-3.5 rounded-xl text-[11px] font-extrabold shrink-0 cursor-pointer ${
                  g.enabled
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)] border border-[var(--border-soft)]'
                }`}
              >
                {g.enabled ? 'Enabled' : 'Off'}
              </button>
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-[11px] text-[var(--ink-muted)]">
          {isDirty ? 'Unsaved changes' : 'Saved & active'}
        </span>
        <button
          type="button"
          onClick={handleSave}
          className="min-h-[42px] px-5 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          Save Games Hub
        </button>
      </div>
    </div>
  );
}
