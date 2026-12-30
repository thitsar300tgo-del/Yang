import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Crown,
  Globe,
  Loader2,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  User,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { formatMmk } from '../data/catalog';
import type {
  BannedUserRecord,
  GameItem,
  GamePackage,
  SavedGameId,
  ServerRegion,
  UserAccount,
  VipTier,
} from '../types/store';
import { formatAccountBannedMessage } from '../utils/ban';
import { resolveGameInputConfig } from '../utils/gameInput';
import { calculateVipDiscount, getVipColorPreset } from '../utils/vip';

type LookupState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'found'; nickname: string; regionCode?: string; valid: boolean }
  | { status: 'not_found'; nickname?: string; regionCode?: string; message: string }
  | { status: 'unavailable'; message: string };

const PLAYER_LOOKUP_CACHE_TTL_MS = 5 * 60_000;
const playerLookupCache = new Map<
  string,
  { at: number; state: Extract<LookupState, { status: 'found' }> }
>();

function toBoolFlag(val: unknown): boolean | null {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') {
    if (val === 1) return true;
    if (val === 0) return false;
  }
  if (typeof val === 'string') {
    const clean = val.trim().toLowerCase();
    if (clean === 'true' || clean === '1' || clean === 'yes') return true;
    if (clean === 'false' || clean === '0' || clean === 'no') return false;
  }
  return null;
}

function extractClientLookupFields(raw: unknown): {
  valid: boolean | null;
  found: boolean | null;
  nickname: string;
  regionCode: string;
  unavailable: boolean;
  message: string;
} {
  const objects: Record<string, unknown>[] = [];
  const seen = new Set<object>();

  const collect = (node: unknown, depth: number) => {
    if (!node || typeof node !== 'object' || depth > 4) return;
    const obj = Array.isArray(node)
      ? (node[0] as Record<string, unknown> | undefined)
      : (node as Record<string, unknown>);
    if (!obj || typeof obj !== 'object' || seen.has(obj)) return;
    seen.add(obj);
    for (const key of ['data', 'result', 'response', 'payload', 'player']) {
      if (obj[key] && typeof obj[key] === 'object') {
        collect(obj[key], depth + 1);
      }
    }
    objects.push(obj);
  };

  collect(raw, 0);

  let valid: boolean | null = null;
  let found: boolean | null = null;
  let nickname = '';
  let regionCode = '';
  let unavailable = false;
  let message = '';

  for (const obj of objects) {
    if (valid === null) {
      valid = toBoolFlag(obj.valid ?? obj.is_valid ?? obj.isValid);
    }
    if (found === null) {
      found = toBoolFlag(obj.found ?? obj.exists);
    }
    if (!nickname) {
      for (const key of ['nickname', 'playerName', 'nick_name', 'player_name', 'username', 'ign']) {
        const val = obj[key];
        if (typeof val === 'string' && val.trim()) {
          nickname = val.trim();
          break;
        }
      }
    }
    if (!regionCode) {
      for (const key of ['region_code', 'regionCode', 'server_region', 'country_code', 'region']) {
        const val = obj[key];
        if (typeof val === 'string' && val.trim()) {
          regionCode = val.trim();
          break;
        }
      }
    }
    if (!unavailable && obj.unavailable === true) {
      unavailable = true;
    }
    if (!message && typeof obj.message === 'string' && obj.message.trim()) {
      message = obj.message.trim();
    }
  }

  return { valid, found, nickname, regionCode, unavailable, message };
}

interface PurchaseModalProps {
  isOpen: boolean;
  game: GameItem | null;
  pkg: GamePackage | null;
  server: ServerRegion;
  user: UserAccount | null;
  banStatus?: BannedUserRecord | null;
  walletBalance: number;
  vipTier?: VipTier | null;
  nextVipTier?: VipTier | null;
  remainingToNextMmk?: number;
  savedId?: SavedGameId;
  onClose: () => void;
  onSaveId: (gameId: string, userId: string, serverId?: string) => void;
  onConfirmPurchase: (params: {
    gameUserId: string;
    gameServerId?: string;
    playerName?: string;
    quantity: number;
    saveIdChecked: boolean;
  }) => Promise<void> | void;
  onGoToRecharge: () => void;
  onRequireLogin: () => void;
  onNotify: (msg: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
}

export function PurchaseModal({
  isOpen,
  game,
  pkg,
  server,
  user,
  banStatus = null,
  walletBalance,
  vipTier,
  nextVipTier,
  remainingToNextMmk = 0,
  savedId,
  onClose,
  onSaveId,
  onConfirmPurchase,
  onGoToRecharge,
  onRequireLogin,
  onNotify,
}: PurchaseModalProps) {
  const [gameUserId, setGameUserId] = useState('');
  const [gameServerId, setGameServerId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [saveIdChecked, setSaveIdChecked] = useState(true);
  const [confirmedChecked, setConfirmedChecked] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lookupState, setLookupState] = useState<LookupState>({ status: 'idle' });
  const [lookupNonce, setLookupNonce] = useState(0);
  const manualLookupImmediateRef = useRef(false);
  const lastInitializedKeyRef = useRef<string | null>(null);

  const inputConfig = useMemo(() => resolveGameInputConfig(game, pkg), [game, pkg]);

  useEffect(() => {
    if (!isOpen || !game || !pkg) {
      lastInitializedKeyRef.current = null;
      return;
    }
    const initKey = `${game.id}::${pkg.id}`;
    if (lastInitializedKeyRef.current === initKey) {
      return;
    }
    lastInitializedKeyRef.current = initKey;

    const resolved = resolveGameInputConfig(game, pkg);
    setGameUserId(resolved.showPrimaryInput ? savedId?.userId || '' : '');
    setGameServerId(
      resolved.showServerInput
        ? savedId?.serverId ||
            (resolved.inputMode === 'server_only' ? savedId?.userId || '' : '')
        : '',
    );
    setQuantity(1);
    setSaveIdChecked(true);
    setConfirmedChecked(false);
    setIsSubmitting(false);
    setLookupState({ status: 'idle' });
    manualLookupImmediateRef.current = false;
  }, [isOpen, game, pkg, savedId]);

  const trimmedUserId = gameUserId.trim();
  const trimmedServerId = gameServerId.trim();

  const isLookupReady = useMemo(() => {
    if (!inputConfig.supportsLookup) return false;
    if (inputConfig.showPrimaryInput && inputConfig.showServerInput) {
      return trimmedUserId.length >= 2 && trimmedServerId.length >= 1;
    }
    if (inputConfig.showPrimaryInput) {
      return trimmedUserId.length >= 2;
    }
    if (inputConfig.showServerInput) {
      return trimmedServerId.length >= 1;
    }
    return false;
  }, [inputConfig, trimmedUserId, trimmedServerId]);

  const isAutoLookupReady = useMemo(() => {
    if (!isLookupReady) return false;
    if (inputConfig.lookupCode === 'mlbb') {
      return trimmedUserId.length >= 5 && trimmedServerId.length >= 3;
    }
    return true;
  }, [isLookupReady, inputConfig.lookupCode, trimmedUserId, trimmedServerId]);

  useEffect(() => {
    const immediate = manualLookupImmediateRef.current;
    if (!isOpen || !game || !inputConfig.supportsLookup || !isLookupReady) {
      manualLookupImmediateRef.current = false;
      return;
    }
    if (!immediate && !isAutoLookupReady) {
      return;
    }

    manualLookupImmediateRef.current = false;
    const primaryPlayerId =
      inputConfig.inputMode === 'server_only' ? trimmedServerId : trimmedUserId;
    const zoneValue = inputConfig.showServerInput ? trimmedServerId : '';
    const cacheKey = `${inputConfig.lookupCode}:${primaryPlayerId}:${zoneValue}:${server}`;

    if (!immediate) {
      const cached = playerLookupCache.get(cacheKey);
      if (cached && Date.now() - cached.at < PLAYER_LOOKUP_CACHE_TTL_MS) {
        setLookupState(cached.state);
        return;
      }
    }

    const delayMs = immediate ? 0 : 280;
    const controller = new AbortController();

    const timer = window.setTimeout(() => {
      setLookupState({ status: 'loading' });

      void fetch('/api/player-lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          game: inputConfig.lookupCode,
          player_id: primaryPlayerId,
          ...(zoneValue ? { zone_id: zoneValue } : {}),
          region: server,
        }),
        signal: controller.signal,
      })
        .then(async (res) => {
          const rawJson = await res.json().catch(() => ({}));
          if (controller.signal.aborted) return;

          const parsed = extractClientLookupFields(rawJson);
          const isValid =
            parsed.valid === true ||
            (parsed.valid !== false &&
              parsed.found === true &&
              Boolean(parsed.nickname || parsed.regionCode));

          if (isValid) {
            const foundState: Extract<LookupState, { status: 'found' }> = {
              status: 'found',
              nickname: parsed.nickname,
              regionCode: parsed.regionCode || undefined,
              valid: true,
            };
            playerLookupCache.set(cacheKey, { at: Date.now(), state: foundState });
            if (playerLookupCache.size > 100) {
              const oldestKey = playerLookupCache.keys().next().value;
              if (oldestKey) playerLookupCache.delete(oldestKey);
            }
            setLookupState(foundState);
            return;
          }

          if (parsed.unavailable || !res.ok) {
            setLookupState({
              status: 'unavailable',
              message:
                parsed.message ||
                'Live nickname & region check is currently unavailable. Please double-check your ID and proceed.',
            });
            return;
          }

          setLookupState({
            status: 'not_found',
            nickname: parsed.nickname || undefined,
            regionCode: parsed.regionCode || undefined,
            message:
              parsed.message ||
              'Player not found. Please double-check your entered ID, or proceed with your order.',
          });
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setLookupState({
            status: 'unavailable',
            message:
              'Unable to check nickname right now. You can still submit your order normally.',
          });
        });
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    isOpen,
    game,
    server,
    inputConfig.supportsLookup,
    inputConfig.lookupCode,
    inputConfig.inputMode,
    inputConfig.showServerInput,
    isLookupReady,
    trimmedUserId,
    trimmedServerId,
    lookupNonce,
  ]);

  if (!isOpen || !game || !pkg) return null;

  const unitPriceMmk = Number(pkg.priceMmk) || 0;
  const originalTotalMmk = unitPriceMmk * quantity;
  const vipDiscount = calculateVipDiscount(originalTotalMmk, user ? vipTier : null);
  const totalMmk = vipDiscount.finalAmountMmk;
  const hasDiscount = vipDiscount.discountAmountMmk > 0;
  const remainingMmk = (Number(walletBalance) || 0) - totalMmk;
  const isSufficient = (Number(walletBalance) || 0) >= totalMmk;
  const vipPreset = vipTier ? getVipColorPreset(vipTier.badgeColor) : null;

  const handleManualLookup = () => {
    if (inputConfig.showPrimaryInput && trimmedUserId.length < 2) {
      onNotify(`${inputConfig.primaryLabel} ကို အနည်းဆုံး ၂ လုံး ထည့်သွင်းပါ။`, 'warn');
      return;
    }
    if (inputConfig.showServerInput && !trimmedServerId) {
      onNotify(`${inputConfig.serverLabel} ကို အရင်ထည့်သွင်းပါ။`, 'warn');
      return;
    }
    manualLookupImmediateRef.current = true;
    setLookupNonce((n) => n + 1);
  };

  const handleSaveIdNow = () => {
    if (!inputConfig.hasAnyInput) return;
    if (inputConfig.showPrimaryInput && !trimmedUserId) {
      onNotify(`${inputConfig.primaryLabel} ကို အရင်ထည့်သွင်းပါ။`, 'warn');
      return;
    }
    if (inputConfig.showServerInput && !trimmedServerId) {
      onNotify(`${inputConfig.serverLabel} ကို ထည့်သွင်းပါ။`, 'warn');
      return;
    }
    onSaveId(
      game.id,
      inputConfig.inputMode === 'server_only' ? trimmedServerId : trimmedUserId,
      inputConfig.showServerInput ? trimmedServerId : undefined,
    );
    onNotify('Game ID ကို Save မှတ်သားပြီးပါပြီ။', 'success');
  };

  const isAccountBanned = Boolean(user && banStatus?.isActive);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!user) {
      onNotify('ဝယ်ယူရန် အကောင့်အရင် ဝင်ရောက်ပေးပါ။', 'warn');
      onRequireLogin();
      return;
    }
    if (isAccountBanned) {
      onNotify(formatAccountBannedMessage(banStatus?.reason), 'error');
      return;
    }
    if (inputConfig.showPrimaryInput && !trimmedUserId) {
      onNotify(`${inputConfig.primaryLabel} ကို ဖြည့်သွင်းပေးပါ။`, 'warn');
      return;
    }
    if (inputConfig.showServerInput && !trimmedServerId) {
      onNotify(`${inputConfig.serverLabel} ကို ဖြည့်သွင်းပေးပါ။`, 'warn');
      return;
    }
    if (!confirmedChecked) {
      onNotify('အချက်အလက်များ မှန်ကန်ကြောင်း အတည်ပြု Checkbox ကို အမှန်ခြစ်ပါ။', 'warn');
      return;
    }
    if (!isSufficient) {
      onNotify('Wallet လက်ကျန်ငွေ မလုံလောက်ပါ။ ကျေးဇူးပြု၍ Recharge ပြုလုပ်ပါ။', 'error');
      return;
    }

    const submittedUserId = !inputConfig.hasAnyInput
      ? 'No ID Required'
      : inputConfig.inputMode === 'server_only'
        ? trimmedServerId
        : trimmedUserId;

    const submittedServerId =
      inputConfig.inputMode === 'id_server' ? trimmedServerId : undefined;

    setIsSubmitting(true);
    try {
      await onConfirmPurchase({
        gameUserId: submittedUserId,
        gameServerId: submittedServerId,
        playerName:
          lookupState.status === 'found' && lookupState.nickname
            ? lookupState.nickname
            : undefined,
        quantity,
        saveIdChecked: inputConfig.hasAnyInput ? saveIdChecked : false,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="purchase-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4"
    >
      <div className="w-full max-w-[430px] sm:max-w-md bg-[var(--bg-page)] rounded-t-3xl sm:rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Grab handle on mobile */}
        <div className="sm:hidden w-10 h-1.5 bg-[var(--border-strong)] rounded-full mx-auto mt-2.5" />

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-soft)] bg-[var(--bg-surface)]">
          <div className="min-w-0">
            <h2
              id="purchase-modal-title"
              className="text-sm font-bold text-[var(--ink-main)] truncate"
            >
              {game.title} — Checkout
            </h2>
            <p className="text-[11px] text-[var(--ink-muted)]">
              {server} Server · ⚡ Instant Delivery
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close purchase modal"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form onSubmit={handleSubmit} noValidate className="p-4 space-y-3.5 overflow-y-auto">
          {isAccountBanned && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-300 p-3 flex items-start gap-2.5 text-red-800"
            >
              <Ban className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-0.5">
                <div className="text-xs font-extrabold text-red-700">
                  Account Banned — ဝယ်ယူမှု ခွင့်မပြုပါ
                </div>
                <p className="text-[11px] leading-relaxed">
                  {formatAccountBannedMessage(banStatus?.reason)}
                </p>
              </div>
            </div>
          )}

          {/* Selected Pack Summary */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl p-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {(pkg.image || pkg.iconBadge) && (
                <div className="w-10 h-10 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] flex items-center justify-center overflow-hidden shrink-0">
                  {pkg.image ? (
                    <img
                      src={pkg.image}
                      alt={pkg.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-base font-bold text-[var(--theme-accent-text)]">
                      {pkg.iconBadge}
                    </span>
                  )}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--ink-main)] truncate">
                  {pkg.name}
                </div>
                <div className="text-[11px] text-[var(--ink-muted)] flex items-center gap-1 mt-0.5">
                  <Zap className="w-3 h-3 text-[#15803d] fill-current shrink-0" />
                  <span className="truncate">{pkg.subLabel || 'Instant Delivery'}</span>
                </div>
                {pkg.customNote && (
                  <div className="text-[10px] text-[var(--ink-soft)] truncate">
                    {pkg.customNote}
                  </div>
                )}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="font-mono-num text-sm font-extrabold text-[var(--theme-accent-text)]">
                {formatMmk(pkg.priceMmk)}
              </div>
              <div className="text-[10px] text-[var(--ink-soft)]">Unit Price</div>
            </div>
          </div>

          {/* Dynamic Account Input Section */}
          {!inputConfig.hasAnyInput ? (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl p-3 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--ink-main)]">
                <ShieldCheck className="w-4 h-4 text-[#15803d] shrink-0" />
                <span>No Game ID Required — Direct / Voucher Top-Up</span>
              </div>
              <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
                ဤပစ္စည်းအတွက် Game ID သို့မဟုတ် Server ID ထည့်သွင်းရန် မလိုအပ်ပါ။ Pack ကို စစ်ဆေးပြီး တိုက်ရိုက်ဝယ်ယူနိုင်ပါသည်။
              </p>
            </div>
          ) : (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--ink-main)]">
                  အချက်အလက်များဖြည့်သွင်းပါ
                </span>
                <div className="flex items-center gap-1.5">
                  {inputConfig.supportsLookup && (
                    <button
                      type="button"
                      onClick={handleManualLookup}
                      disabled={lookupState.status === 'loading'}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--ink-main)] text-[11px] font-bold hover:border-[var(--theme-accent-text)] disabled:opacity-60 cursor-pointer transition-colors"
                    >
                      {lookupState.status === 'loading' ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Search className="w-3 h-3 text-[var(--theme-accent-text)]" />
                      )}
                      <span>Check</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveIdNow}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg-pill)] text-[var(--bg-pill-ink)] text-[11px] font-bold hover:brightness-95 cursor-pointer transition-colors"
                  >
                    <BookmarkCheck className="w-3.5 h-3.5" />
                    <span>Save ID</span>
                  </button>
                </div>
              </div>

              <div
                className={`grid gap-2.5 ${
                  inputConfig.showPrimaryInput && inputConfig.showServerInput
                    ? 'grid-cols-2'
                    : 'grid-cols-1'
                }`}
              >
                {inputConfig.showPrimaryInput && (
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--ink-muted)] mb-1">
                      {inputConfig.primaryLabel} <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={gameUserId}
                      onChange={(e) => {
                        setGameUserId(e.target.value);
                        setLookupState({ status: 'idle' });
                      }}
                      placeholder={inputConfig.primaryPlaceholder}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] font-mono-num text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                    />
                  </div>
                )}

                {inputConfig.showServerInput && (
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--ink-muted)] mb-1">
                      {inputConfig.serverLabel} <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={gameServerId}
                      onChange={(e) => {
                        setGameServerId(e.target.value);
                        setLookupState({ status: 'idle' });
                      }}
                      placeholder={inputConfig.serverPlaceholder}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] font-mono-num text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                    />
                  </div>
                )}
              </div>

              {/* Live Player Nickname & Region/Server Display Boxes */}
              {inputConfig.supportsLookup && (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2">
                    {/* Nickname Display Box */}
                    <div
                      className={`min-w-0 rounded-xl border px-2.5 py-2 transition-colors ${
                        lookupState.status === 'found'
                          ? 'bg-emerald-50 border-emerald-200 text-[#15803d]'
                          : lookupState.status === 'not_found'
                            ? 'bg-amber-50 border-amber-200 text-[#92400e]'
                            : 'bg-[var(--bg-subtle)] border-[var(--border-soft)] text-[var(--ink-muted)]'
                      }`}
                    >
                      <div className="flex items-center gap-1 text-[10px] font-semibold opacity-80">
                        {lookupState.status === 'loading' ? (
                          <Loader2 className="w-3 h-3 animate-spin text-[var(--theme-accent-text)] shrink-0" />
                        ) : lookupState.status === 'found' ? (
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                        ) : lookupState.status === 'not_found' ? (
                          <AlertTriangle className="w-3 h-3 shrink-0 text-[#d97706]" />
                        ) : (
                          <User className="w-3 h-3 shrink-0" />
                        )}
                        <span className="truncate">Nickname</span>
                      </div>
                      <div
                        title={
                          lookupState.status === 'found' || lookupState.status === 'not_found'
                            ? lookupState.nickname
                            : undefined
                        }
                        className={`mt-0.5 text-xs truncate ${
                          lookupState.status === 'found'
                            ? 'font-extrabold text-[#15803d]'
                            : lookupState.status === 'not_found'
                              ? 'font-bold text-[#92400e]'
                              : 'font-semibold text-[var(--ink-muted)]'
                        }`}
                      >
                        {lookupState.status === 'loading'
                          ? 'Checking...'
                          : lookupState.status === 'found'
                            ? lookupState.nickname || 'Verified (No nickname)'
                            : lookupState.status === 'not_found'
                              ? lookupState.nickname || 'Not found'
                              : lookupState.status === 'unavailable'
                                ? 'Unavailable'
                                : 'Enter ID to check'}
                      </div>
                    </div>

                    {/* Region / Server Display Box */}
                    <div
                      className={`min-w-0 rounded-xl border px-2.5 py-2 transition-colors ${
                        lookupState.status === 'found' && lookupState.regionCode
                          ? 'bg-emerald-50 border-emerald-200 text-[#15803d]'
                          : lookupState.status === 'not_found'
                            ? 'bg-amber-50 border-amber-200 text-[#92400e]'
                            : 'bg-[var(--bg-subtle)] border-[var(--border-soft)] text-[var(--ink-muted)]'
                      }`}
                    >
                      <div className="flex items-center gap-1 text-[10px] font-semibold opacity-80">
                        {lookupState.status === 'loading' ? (
                          <Loader2 className="w-3 h-3 animate-spin text-[var(--theme-accent-text)] shrink-0" />
                        ) : (
                          <Globe className="w-3 h-3 shrink-0" />
                        )}
                        <span className="truncate">Region / Server</span>
                      </div>
                      <div
                        title={
                          lookupState.status === 'found' || lookupState.status === 'not_found'
                            ? lookupState.regionCode
                            : undefined
                        }
                        className={`mt-0.5 text-xs truncate font-mono-num ${
                          lookupState.status === 'found' && lookupState.regionCode
                            ? 'font-extrabold text-[#15803d]'
                            : lookupState.status === 'not_found' && lookupState.regionCode
                              ? 'font-bold text-[#92400e]'
                              : 'font-semibold text-[var(--ink-muted)]'
                        }`}
                      >
                        {lookupState.status === 'loading'
                          ? 'Checking...'
                          : lookupState.status === 'found'
                            ? lookupState.regionCode || 'Unavailable'
                            : lookupState.status === 'not_found'
                              ? lookupState.regionCode || 'Unavailable'
                              : lookupState.status === 'unavailable'
                                ? 'Unavailable'
                                : 'Auto-detect'}
                      </div>
                    </div>
                  </div>

                  {lookupState.status === 'not_found' && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 flex items-start gap-2 text-[11px] text-[#92400e] leading-relaxed">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#d97706]" />
                      <span>
                        {lookupState.message} You can still place your order normally.
                      </span>
                    </div>
                  )}

                  {lookupState.status === 'unavailable' && (
                    <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-3 py-2 text-[10px] text-[var(--ink-muted)] leading-relaxed">
                      {lookupState.message}
                    </div>
                  )}
                </div>
              )}

              <label className="flex items-center gap-2 pt-0.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={saveIdChecked}
                  onChange={(e) => setSaveIdChecked(e.target.checked)}
                  className="w-4 h-4 accent-[#d97706] rounded"
                />
                <span className="text-[11px] text-[var(--ink-muted)]">
                  နောက်တစ်ကြိမ်အတွက် Save ID မှတ်ထားမည်
                </span>
              </label>
            </div>
          )}

          {/* Quantity Selector */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl p-3 flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-[var(--ink-main)]">Quantity (အရေအတွက်)</div>
              <div className="text-[11px] text-[var(--ink-muted)]">Max 10 per order</div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Decrease quantity"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="w-9 h-9 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] flex items-center justify-center text-[var(--ink-main)] hover:bg-[var(--bg-pill)] cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-7 text-center font-mono-num text-sm font-bold text-[var(--ink-main)]">
                {quantity}
              </span>
              <button
                type="button"
                aria-label="Increase quantity"
                onClick={() => setQuantity((q) => Math.min(10, q + 1))}
                className="w-9 h-9 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] flex items-center justify-center text-[var(--ink-main)] hover:bg-[var(--bg-pill)] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Wallet Balance vs Total Check */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--ink-muted)] inline-flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-[var(--theme-accent-text)]" />
                Wallet Balance
              </span>
              <span className="font-mono-num font-bold text-[var(--ink-main)]">
                {formatMmk(walletBalance)}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--ink-muted)]">
                {hasDiscount
                  ? `မူလဈေး (Original Price · ${quantity}x)`
                  : `Total Price (${quantity}x)`}
              </span>
              <span
                className={
                  hasDiscount
                    ? 'font-mono-num text-xs text-[var(--ink-soft)] line-through'
                    : 'font-mono-num font-extrabold text-[var(--theme-accent-text)] text-sm'
                }
              >
                {formatMmk(originalTotalMmk)}
              </span>
            </div>

            {hasDiscount && vipTier && (
              <>
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[#15803d]">
                    <Crown className="w-3.5 h-3.5 text-[var(--theme-accent-text)]" />
                    <span>
                      {vipTier.badgeIcon || '⭐'} {vipTier.name} (-{vipDiscount.discountPercent}% OFF)
                    </span>
                  </span>
                  <span className="font-mono-num font-bold text-[#15803d]">
                    -{formatMmk(vipDiscount.discountAmountMmk)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[var(--ink-main)]">
                    ဖြတ်တောက်မည့်ဈေး (Final Paid Price)
                  </span>
                  <span className="font-mono-num font-extrabold text-[var(--theme-accent-text)] text-sm">
                    {formatMmk(totalMmk)}
                  </span>
                </div>
              </>
            )}

            {user && vipTier && hasDiscount && vipPreset && (
              <div className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center justify-between gap-2 ${vipPreset.badgeClass}`}>
                <span>
                  {vipTier.badgeIcon || '⭐'} {vipTier.name} (-{vipDiscount.discountPercent}% OFF) အလိုအလျောက် တွက်ချက်ပေးပြီးပါပြီ။
                </span>
              </div>
            )}

            {user && vipTier && !hasDiscount && vipPreset && (
              <div className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center justify-between gap-2 ${vipPreset.badgeClass}`}>
                <span>
                  {vipTier.badgeIcon || '⭐'} {vipTier.name} ({Number(vipTier.discountPercent) || 0}% OFF) Active Member
                </span>
              </div>
            )}

            {user && !hasDiscount && nextVipTier && (
              <div className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-soft)] text-[10px] font-semibold text-[var(--ink-muted)]">
                👑 {nextVipTier.name} ({nextVipTier.discountPercent}% OFF) ရရှိရန် Completed Order စုစုပေါင်း {formatMmk(remainingToNextMmk)} ထပ်မံဝယ်ယူရန် လိုပါသေးသည်။
              </div>
            )}

            <div className="pt-2 border-t border-[var(--border-soft)] flex items-center justify-between text-xs">
              <span className="text-[var(--ink-muted)]">
                {isSufficient ? 'ဝယ်ပြီးနောက် ကျန်ငွေ' : 'လိုအပ်သောငွေ'}
              </span>
              <span
                className={`font-mono-num font-bold ${
                  isSufficient ? 'text-[#15803d]' : 'text-red-600'
                }`}
              >
                {isSufficient
                  ? formatMmk(remainingMmk)
                  : formatMmk(Math.abs(remainingMmk))}
              </span>
            </div>

            {!isSufficient && (
              <div className="mt-1 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[#92400e] flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-medium">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-[#d97706]" />
                  <span>Wallet ငွေမလုံလောက်ပါ</span>
                </div>
                <button
                  type="button"
                  onClick={onGoToRecharge}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-[11px] font-bold shrink-0 cursor-pointer"
                >
                  Recharge
                </button>
              </div>
            )}
          </div>

          {/* Confirmation Checkbox */}
          <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={confirmedChecked}
              onChange={(e) => setConfirmedChecked(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#d97706] rounded shrink-0"
            />
            <span className="text-[11px] text-[var(--ink-main)] leading-snug">
              {!inputConfig.hasAnyInput
                ? 'ရွေးချယ်ထားသော Pack နှင့် အချက်အလက်များ မှန်ကန်ကြောင်း အတည်ပြုပါသည်။'
                : inputConfig.showPrimaryInput && inputConfig.showServerInput
                  ? `${inputConfig.primaryLabel}, ${inputConfig.serverLabel} နှင့် ရွေးချယ်ထားသော Pack မှန်ကန်ကြောင်း အတည်ပြုပါသည်။`
                  : inputConfig.showServerInput
                    ? `${inputConfig.serverLabel} နှင့် ရွေးချယ်ထားသော Pack မှန်ကန်ကြောင်း အတည်ပြုပါသည်။`
                    : `${inputConfig.primaryLabel} နှင့် ရွေးချယ်ထားသော Pack မှန်ကန်ကြောင်း အတည်ပြုပါသည်။`}
            </span>
          </label>

          {/* Submit CTA */}
          <div className="pt-1 flex items-center gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-4 h-11 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs font-bold text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isAccountBanned}
              className="flex-1 h-11 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm hover:brightness-95 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed transition-all cursor-pointer"
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isAccountBanned ? (
                <Ban className="w-4 h-4" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>
                {isAccountBanned
                  ? 'Account Banned'
                  : isSubmitting
                    ? 'Processing Order...'
                    : `Pay ${formatMmk(totalMmk)} & Buy Now`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
