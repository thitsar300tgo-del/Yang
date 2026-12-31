import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Edit3,
  Gift,
  History,
  Loader2,
  Plus,
  Power,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { formatMmk } from '../data/catalog';
import type {
  GiftCodeFormInput,
  GiftCodeRecord,
  GiftCodeRedemptionRecord,
  GiftCodeStatus,
  GiftCodeType,
} from '../types/store';
import {
  GIFT_CODE_RANDOM_SPLIT_MIN_SLICE_MMK,
  GIFT_CODE_RANDOM_SPLIT_MIN_USERS,
  GIFT_CODE_RANDOM_SPLIT_STEP_MMK,
  formatGiftCodeDate,
  generateReadableGiftCode,
  normalizeGiftCode,
  normalizeGiftCodeType,
  validateGiftCodeInput,
} from '../utils/giftCodes';

interface AdminGiftCodesPanelProps {
  onListCodes: () => Promise<{
    ok: boolean;
    giftCodes?: GiftCodeRecord[];
    schemaNeedsMigration?: boolean;
    error?: string;
  }>;
  onCreateCode: (input: GiftCodeFormInput) => Promise<{
    ok: boolean;
    giftCode?: GiftCodeRecord;
    schemaNeedsMigration?: boolean;
    error?: string;
  }>;
  onUpdateCode: (
    id: string,
    input: Partial<GiftCodeFormInput>,
  ) => Promise<{ ok: boolean; giftCode?: GiftCodeRecord; error?: string }>;
  onToggleCode: (
    id: string,
    isActive: boolean,
  ) => Promise<{ ok: boolean; giftCode?: GiftCodeRecord; error?: string }>;
  onDeleteCode: (id: string) => Promise<{ ok: boolean; deletedId?: string; error?: string }>;
  onFetchRedemptions: (id: string) => Promise<{
    ok: boolean;
    redemptions?: GiftCodeRedemptionRecord[];
    error?: string;
  }>;
  onNotify: (msg: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
}

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

function statusBadgeClass(status: GiftCodeStatus): string {
  switch (status) {
    case 'Active':
      return 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30';
    case 'Disabled':
      return 'bg-slate-500/15 text-slate-700 border-slate-400/35';
    case 'Expired':
      return 'bg-amber-500/15 text-amber-800 border-amber-500/35';
    case 'Exhausted':
      return 'bg-rose-500/15 text-rose-700 border-rose-500/30';
  }
}

export function AdminGiftCodesPanel({
  onListCodes,
  onCreateCode,
  onUpdateCode,
  onToggleCode,
  onDeleteCode,
  onFetchRedemptions,
  onNotify,
}: AdminGiftCodesPanelProps) {
  const [codes, setCodes] = useState<GiftCodeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Form state (shared for Create and Edit)
  const [editingCode, setEditingCode] = useState<GiftCodeRecord | null>(null);
  const [codeTypeInput, setCodeTypeInput] = useState<GiftCodeType>('fixed');
  const [codeInput, setCodeInput] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [maxUsesInput, setMaxUsesInput] = useState('1');
  const [perUserLimitInput, setPerUserLimitInput] = useState('1');
  const [expiresAtInput, setExpiresAtInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [isActiveInput, setIsActiveInput] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  // Row actions state
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Expanded redemptions history state
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [redemptionsByCode, setRedemptionsByCode] = useState<
    Record<string, GiftCodeRedemptionRecord[]>
  >({});
  const [loadingHistoryId, setLoadingHistoryId] = useState<string | null>(null);
  const [historyErrorByCode, setHistoryErrorByCode] = useState<Record<string, string>>({});

  const loadCodes = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const res = await onListCodes();
    if (!res.ok) {
      setSchemaMissing(Boolean(res.schemaNeedsMigration));
      setLoadError(res.error || 'Failed to load gift codes.');
    } else {
      setSchemaMissing(false);
      setCodes(res.giftCodes || []);
    }
    setLoading(false);
  }, [onListCodes]);

  useEffect(() => {
    void loadCodes();
  }, [loadCodes]);

  const resetForm = useCallback(() => {
    setEditingCode(null);
    setCodeTypeInput('fixed');
    setCodeInput('');
    setAmountInput('');
    setMaxUsesInput('1');
    setPerUserLimitInput('1');
    setExpiresAtInput('');
    setNoteInput('');
    setIsActiveInput(true);
    setFormError(null);
  }, []);

  const handleSelectCodeType = (nextType: GiftCodeType) => {
    if (editingCode) return;
    setCodeTypeInput(nextType);
    setFormError(null);
    if (nextType === 'random_split') {
      const curUsers = Math.floor(Number(maxUsesInput) || 0);
      if (curUsers < GIFT_CODE_RANDOM_SPLIT_MIN_USERS) {
        setMaxUsesInput('5');
      }
      setPerUserLimitInput('1');
    } else {
      if (maxUsesInput === '5' && !amountInput) {
        setMaxUsesInput('1');
      }
    }
  };

  const handleStartEdit = (item: GiftCodeRecord) => {
    const resolvedType = normalizeGiftCodeType(item.codeType);
    setEditingCode(item);
    setCodeTypeInput(resolvedType);
    setCodeInput(item.code);
    setAmountInput(
      String(resolvedType === 'random_split' ? item.totalPoolMmk : item.amountMmk),
    );
    setMaxUsesInput(String(item.maxUses));
    setPerUserLimitInput(resolvedType === 'random_split' ? '1' : String(item.perUserLimit));
    setExpiresAtInput(toDatetimeLocalValue(item.expiresAt));
    setNoteInput(item.note || '');
    setIsActiveInput(item.isActive);
    setFormError(null);
  };

  const handleGenerateCode = () => {
    if (editingCode) return;
    setCodeInput(generateReadableGiftCode('YY'));
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;
    setFormError(null);

    let parsedExpiry: string | null = null;
    const rawExpiry = expiresAtInput.trim();
    if (rawExpiry) {
      const expiryDate = new Date(rawExpiry);
      if (Number.isNaN(expiryDate.getTime())) {
        setFormError('Expiry date/time is invalid.');
        return;
      }
      parsedExpiry = expiryDate.toISOString();
    }

    const activeCodeType = editingCode
      ? normalizeGiftCodeType(editingCode.codeType)
      : codeTypeInput;

    const validated = validateGiftCodeInput({
      code: editingCode ? editingCode.code : codeInput,
      codeType: activeCodeType,
      amountMmk: amountInput,
      totalPoolMmk: activeCodeType === 'random_split' ? amountInput : undefined,
      maxUses: maxUsesInput,
      perUserLimit: activeCodeType === 'random_split' ? 1 : perUserLimitInput,
      expiresAt: parsedExpiry,
      note: noteInput,
      isActive: isActiveInput,
      requireCode: !editingCode,
      currentUsedCount: editingCode ? editingCode.usedCount : 0,
    });

    if (!validated.ok) {
      setFormError(validated.error);
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      if (editingCode) {
        const res = await onUpdateCode(editingCode.id, {
          codeType: activeCodeType,
          amountMmk: validated.value.amountMmk,
          totalPoolMmk:
            activeCodeType === 'random_split' ? validated.value.totalPoolMmk : undefined,
          maxUses: validated.value.maxUses,
          perUserLimit: validated.value.perUserLimit,
          expiresAt: validated.value.expiresAt,
          note: validated.value.note,
          isActive: validated.value.isActive,
        });
        if (!res.ok || !res.giftCode) {
          setFormError(res.error || 'Failed to update gift code.');
          return;
        }
        setCodes((prev) =>
          prev.map((c) => (c.id === res.giftCode!.id ? res.giftCode! : c)),
        );
        onNotify(`Gift code ${res.giftCode.code} updated.`, 'success');
        resetForm();
      } else {
        const res = await onCreateCode({
          code: validated.value.code!,
          codeType: activeCodeType,
          amountMmk: validated.value.amountMmk,
          totalPoolMmk:
            activeCodeType === 'random_split' ? validated.value.totalPoolMmk : undefined,
          maxUses: validated.value.maxUses,
          perUserLimit: validated.value.perUserLimit,
          expiresAt: validated.value.expiresAt,
          note: validated.value.note,
          isActive: validated.value.isActive,
        });
        if (!res.ok || !res.giftCode) {
          if (res.schemaNeedsMigration) setSchemaMissing(true);
          setFormError(res.error || 'Failed to create gift code.');
          return;
        }
        setCodes((prev) => [res.giftCode!, ...prev]);
        onNotify(`Gift code ${res.giftCode.code} created.`, 'success');
        resetForm();
      }
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleCopyCode = async (item: GiftCodeRecord) => {
    try {
      await navigator.clipboard.writeText(item.code);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((curr) => (curr === item.id ? null : curr)), 1600);
      onNotify(`Copied ${item.code}`, 'success');
    } catch {
      onNotify('Copy failed. Please select and copy manually.', 'warn');
    }
  };

  const handleToggle = async (item: GiftCodeRecord) => {
    if (togglingId) return;
    setTogglingId(item.id);
    try {
      const nextActive = !item.isActive;
      const res = await onToggleCode(item.id, nextActive);
      if (!res.ok || !res.giftCode) {
        onNotify(res.error || 'Could not update code status.', 'error');
        return;
      }
      setCodes((prev) => prev.map((c) => (c.id === res.giftCode!.id ? res.giftCode! : c)));
      if (editingCode?.id === res.giftCode.id) {
        setEditingCode(res.giftCode);
        setIsActiveInput(res.giftCode.isActive);
      }
      onNotify(
        `${res.giftCode.code} is now ${res.giftCode.isActive ? 'Enabled' : 'Disabled'}.`,
        'success',
      );
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async (item: GiftCodeRecord) => {
    if (deletingId) return;
    setDeletingId(item.id);
    try {
      const res = await onDeleteCode(item.id);
      if (!res.ok) {
        onNotify(res.error || 'Could not delete gift code.', 'error');
        setConfirmDeleteId(null);
        return;
      }
      setCodes((prev) => prev.filter((c) => c.id !== item.id));
      if (editingCode?.id === item.id) resetForm();
      if (expandedId === item.id) setExpandedId(null);
      setConfirmDeleteId(null);
      onNotify(`Deleted gift code ${item.code}.`, 'success');
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggleRedemptions = async (item: GiftCodeRecord) => {
    if (expandedId === item.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(item.id);
    setLoadingHistoryId(item.id);
    setHistoryErrorByCode((prev) => ({ ...prev, [item.id]: '' }));
    const res = await onFetchRedemptions(item.id);
    if (!res.ok) {
      setHistoryErrorByCode((prev) => ({
        ...prev,
        [item.id]: res.error || 'Failed to load redemptions.',
      }));
    } else {
      setRedemptionsByCode((prev) => ({ ...prev, [item.id]: res.redemptions || [] }));
    }
    setLoadingHistoryId(null);
  };

  const summary = useMemo(() => {
    const active = codes.filter((c) => c.status === 'Active').length;
    const totalUses = codes.reduce((sum, c) => sum + c.usedCount, 0);
    const remaining = codes.reduce((sum, c) => sum + c.remainingUses, 0);
    return { total: codes.length, active, totalUses, remaining };
  }, [codes]);

  const filteredCodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return codes;
    return codes.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        (c.note || '').toLowerCase().includes(q) ||
        c.status.toLowerCase().includes(q) ||
        (c.codeType === 'random_split' ? 'random split' : 'fixed').includes(q),
    );
  }, [codes, searchQuery]);

  const isRandomSplitForm = codeTypeInput === 'random_split';
  const parsedFormUsers = Math.max(
    GIFT_CODE_RANDOM_SPLIT_MIN_USERS,
    Math.floor(Number(maxUsesInput) || 5),
  );
  const minRandomPoolMmk = GIFT_CODE_RANDOM_SPLIT_MIN_SLICE_MMK * parsedFormUsers;
  const lockRandomPoolFields = Boolean(
    editingCode &&
      normalizeGiftCodeType(editingCode.codeType) === 'random_split' &&
      editingCode.usedCount > 0,
  );

  return (
    <div className="space-y-4">
      {/* Header & Summary */}
      <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 border border-amber-500/25">
              <Gift className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-[var(--ink-main)]">
                Gift Codes Manager
              </h3>
              <p className="text-[11px] text-[var(--ink-muted)]">
                Create, manage, and audit single-use or multi-use wallet credit codes.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadCodes()}
            disabled={loading}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3 text-[11px] font-bold text-[var(--ink-main)] hover:bg-black/5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
              Total Codes
            </div>
            <div className="font-mono-num text-base font-extrabold text-[var(--ink-main)]">
              {summary.total}
            </div>
          </div>
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
              Active
            </div>
            <div className="font-mono-num text-base font-extrabold text-emerald-700">
              {summary.active}
            </div>
          </div>
          <div className="rounded-xl border border-purple-500/25 bg-purple-500/10 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-purple-700">
              Total Redeemed
            </div>
            <div className="font-mono-num text-base font-extrabold text-purple-700">
              {summary.totalUses}
            </div>
          </div>
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-800">
              Remaining Uses
            </div>
            <div className="font-mono-num text-base font-extrabold text-amber-800">
              {summary.remaining}
            </div>
          </div>
        </div>

        {schemaMissing && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-400/50 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-900">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
            <div>
              <span className="font-bold">Database migration required:</span> Run{' '}
              <code className="font-mono text-[10px] bg-amber-100 px-1 py-0.5 rounded">
                supabase/migrations/20261230_gift_codes.sql
              </code>{' '}
              (and{' '}
              <code className="font-mono text-[10px] bg-amber-100 px-1 py-0.5 rounded">
                20261231_fix_gift_redeem_wallet_table.sql
              </code>
              ) in Supabase SQL Editor to enable Gift Codes.
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 shadow-xs space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--ink-main)]">
            {editingCode ? (
              <>
                <Edit3 className="h-3.5 w-3.5 text-amber-600" />
                <span>Edit Gift Code: {editingCode.code}</span>
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5 text-emerald-600" />
                <span>Create New Gift Code</span>
              </>
            )}
          </div>
          {editingCode && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              <span>Cancel Edit</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Code Type Selector */}
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-[var(--ink-main)] mb-1">
              Gift Code Type
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={Boolean(editingCode)}
                onClick={() => handleSelectCodeType('fixed')}
                className={`min-h-[40px] rounded-xl border px-3 py-2 text-left transition-all cursor-pointer disabled:cursor-not-allowed ${
                  !isRandomSplitForm
                    ? 'border-emerald-500/60 bg-emerald-500/12 text-emerald-800 shadow-2xs'
                    : 'border-[var(--border-soft)] bg-[var(--bg-main)] text-[var(--ink-muted)] hover:text-[var(--ink-main)] disabled:opacity-50'
                }`}
              >
                <div className="text-[11px] font-extrabold">Fixed Amount</div>
                <div className="text-[10px] opacity-80">Every user gets the same MMK</div>
              </button>
              <button
                type="button"
                disabled={Boolean(editingCode)}
                onClick={() => handleSelectCodeType('random_split')}
                className={`min-h-[40px] rounded-xl border px-3 py-2 text-left transition-all cursor-pointer disabled:cursor-not-allowed ${
                  isRandomSplitForm
                    ? 'border-purple-500/60 bg-purple-500/12 text-purple-800 shadow-2xs'
                    : 'border-[var(--border-soft)] bg-[var(--bg-main)] text-[var(--ink-muted)] hover:text-[var(--ink-main)] disabled:opacity-50'
                }`}
              >
                <div className="text-[11px] font-extrabold">Random Split Pool</div>
                <div className="text-[10px] opacity-80">Pool split randomly among users</div>
              </button>
            </div>
          </div>

          {/* Code */}
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-[var(--ink-main)] mb-1">
              Code (4–32 chars, A–Z, 0–9, hyphen)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={codeInput}
                disabled={Boolean(editingCode)}
                onChange={(e) => setCodeInput(normalizeGiftCode(e.target.value))}
                placeholder={isRandomSplitForm ? 'e.g. LUCKY1000' : 'e.g. WELCOME5000'}
                maxLength={32}
                className="flex-1 min-h-[40px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3 text-xs font-mono font-bold tracking-wider uppercase text-[var(--ink-main)] disabled:opacity-60"
              />
              {!editingCode && (
                <button
                  type="button"
                  onClick={handleGenerateCode}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-purple-500/35 bg-purple-500/10 px-3 text-[11px] font-bold text-purple-700 hover:bg-purple-500/20 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Generate</span>
                </button>
              )}
            </div>
          </div>

          {/* Amount MMK OR Total Pool MMK */}
          <div>
            <label className="block text-[11px] font-bold text-[var(--ink-main)] mb-1">
              {isRandomSplitForm ? 'Total Pool Amount (MMK) *' : 'Amount (MMK) *'}
            </label>
            <input
              type="number"
              min={isRandomSplitForm ? minRandomPoolMmk : 1}
              step={isRandomSplitForm ? GIFT_CODE_RANDOM_SPLIT_STEP_MMK : 1}
              disabled={lockRandomPoolFields}
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder={isRandomSplitForm ? '1000' : '5000'}
              required
              className="w-full min-h-[40px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3 text-xs font-mono-num text-[var(--ink-main)] disabled:opacity-60"
            />
            {isRandomSplitForm && (
              <p className="mt-1 text-[10px] text-[var(--ink-muted)]">
                {lockRandomPoolFields
                  ? 'Locked after first redemption.'
                  : `Min ${minRandomPoolMmk.toLocaleString()} MMK (${GIFT_CODE_RANDOM_SPLIT_MIN_SLICE_MMK} × users) · multiples of ${GIFT_CODE_RANDOM_SPLIT_STEP_MMK} MMK`}
              </p>
            )}
          </div>

          {/* Max total uses OR Number of users */}
          <div>
            <label className="block text-[11px] font-bold text-[var(--ink-main)] mb-1">
              {isRandomSplitForm ? 'Number of Users (Max Redeemers) *' : 'Max Total Uses *'}
              {editingCode && (
                <span className="ml-1 text-[10px] font-normal text-[var(--ink-muted)]">
                  (min {editingCode.usedCount})
                </span>
              )}
            </label>
            <input
              type="number"
              min={
                isRandomSplitForm
                  ? Math.max(GIFT_CODE_RANDOM_SPLIT_MIN_USERS, editingCode?.usedCount || 0)
                  : editingCode
                    ? Math.max(1, editingCode.usedCount)
                    : 1
              }
              step={1}
              disabled={lockRandomPoolFields}
              value={maxUsesInput}
              onChange={(e) => setMaxUsesInput(e.target.value)}
              required
              className="w-full min-h-[40px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3 text-xs font-mono-num text-[var(--ink-main)] disabled:opacity-60"
            />
            {isRandomSplitForm && (
              <p className="mt-1 text-[10px] text-[var(--ink-muted)]">
                Default 5 users · min {GIFT_CODE_RANDOM_SPLIT_MIN_USERS} users (pre-generated & shuffled server-side)
              </p>
            )}
          </div>

          {/* Per-user limit */}
          <div>
            <label className="block text-[11px] font-bold text-[var(--ink-main)] mb-1">
              Per-User Limit
            </label>
            <input
              type="number"
              min={1}
              step={1}
              disabled={isRandomSplitForm}
              value={isRandomSplitForm ? '1' : perUserLimitInput}
              onChange={(e) => setPerUserLimitInput(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3 text-xs font-mono-num text-[var(--ink-main)] disabled:opacity-60"
            />
            {isRandomSplitForm && (
              <p className="mt-1 text-[10px] text-[var(--ink-muted)]">
                Fixed at 1 redemption per user for random splits.
              </p>
            )}
          </div>

          {/* Expiry */}
          <div>
            <label className="block text-[11px] font-bold text-[var(--ink-main)] mb-1">
              Expiry Date/Time (Optional)
            </label>
            <div className="flex gap-1.5">
              <input
                type="datetime-local"
                value={expiresAtInput}
                onChange={(e) => setExpiresAtInput(e.target.value)}
                className="flex-1 min-h-[40px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3 text-xs text-[var(--ink-main)]"
              />
              {expiresAtInput && (
                <button
                  type="button"
                  onClick={() => setExpiresAtInput('')}
                  title="Clear expiry"
                  className="inline-flex min-h-[40px] w-10 items-center justify-center rounded-xl border border-[var(--border-soft)] text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Internal note */}
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-[var(--ink-main)] mb-1">
              Internal Note / Label (Optional, Admin-only)
            </label>
            <input
              type="text"
              value={noteInput}
              maxLength={200}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="e.g. New Year Facebook giveaway"
              className="w-full min-h-[40px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3 text-xs text-[var(--ink-main)]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-[var(--ink-main)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isActiveInput}
              onChange={(e) => setIsActiveInput(e.target.checked)}
              className="h-4 w-4 rounded accent-emerald-600"
            />
            <span>Active (immediately redeemable)</span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[var(--theme-accent-bg)] px-4 text-xs font-extrabold text-[var(--theme-accent-ink)] shadow-xs hover:brightness-105 disabled:opacity-60 cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : editingCode ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            <span>{editingCode ? 'Save Changes' : 'Create Gift Code'}</span>
          </button>
        </div>

        {formError && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}
      </form>

      {/* Codes List */}
      <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-extrabold text-[var(--ink-main)]">
            All Gift Codes ({filteredCodes.length})
          </h4>
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search code, note, status..."
              className="w-full min-h-[34px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] pl-8 pr-3 text-[11px] text-[var(--ink-main)]"
            />
          </div>
        </div>

        {loading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-[var(--ink-muted)]">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading gift codes...</span>
          </div>
        ) : loadError ? (
          <div className="rounded-xl border border-rose-400/40 bg-rose-50 px-3 py-3 text-xs text-rose-700">
            {loadError}
          </div>
        ) : filteredCodes.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--ink-muted)]">
            {codes.length === 0
              ? 'No gift codes created yet. Use the form above to create your first code.'
              : 'No gift codes match your search.'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredCodes.map((item) => {
              const pct =
                item.maxUses > 0 ? Math.min(100, (item.usedCount / item.maxUses) * 100) : 0;
              const isExpanded = expandedId === item.id;
              const historyList = redemptionsByCode[item.id] || [];
              const historyErr = historyErrorByCode[item.id];
              const canDelete = item.usedCount === 0;

              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-extrabold tracking-wider text-[var(--ink-main)]">
                          {item.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyCode(item)}
                          className="inline-flex h-6 items-center gap-1 rounded-md border border-[var(--border-soft)] bg-[var(--bg-surface)] px-1.5 text-[10px] font-bold text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer"
                          title="Copy code"
                        >
                          {copiedId === item.id ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{copiedId === item.id ? 'Copied' : 'Copy'}</span>
                        </button>
                        <span
                          className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold ${statusBadgeClass(
                            item.status,
                          )}`}
                        >
                          {item.status}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold ${
                            item.codeType === 'random_split'
                              ? 'border-purple-500/35 bg-purple-500/12 text-purple-800'
                              : 'border-slate-400/35 bg-slate-500/10 text-slate-700'
                          }`}
                        >
                          {item.codeType === 'random_split' ? 'Random Split' : 'Fixed'}
                        </span>
                      </div>

                      {item.codeType === 'random_split' ? (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--ink-muted)]">
                          <span>
                            Pool:{' '}
                            <strong className="font-mono-num text-purple-700">
                              {formatMmk(item.totalPoolMmk)}
                            </strong>
                          </span>
                          <span>
                            Claimed:{' '}
                            <strong className="font-mono-num text-[var(--ink-main)]">
                              {item.usedCount} / {item.maxUses} users
                            </strong>{' '}
                            ({item.remainingUses} left)
                          </span>
                          <span>
                            Paid out:{' '}
                            <strong className="font-mono-num text-emerald-700">
                              {formatMmk(item.paidOutMmk)}
                            </strong>
                          </span>
                          <span>
                            Remaining pool:{' '}
                            <strong className="font-mono-num text-amber-700">
                              {formatMmk(item.remainingPoolMmk)}
                            </strong>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatGiftCodeDate(item.expiresAt)}
                          </span>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--ink-muted)]">
                          <span className="font-mono-num font-bold text-emerald-700">
                            {formatMmk(item.amountMmk)}
                          </span>
                          <span>
                            Uses:{' '}
                            <strong className="font-mono-num text-[var(--ink-main)]">
                              {item.usedCount} / {item.maxUses}
                            </strong>{' '}
                            ({item.remainingUses} left)
                          </span>
                          <span>Per-user: {item.perUserLimit}</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatGiftCodeDate(item.expiresAt)}
                          </span>
                        </div>
                      )}

                      {item.note && (
                        <div className="text-[11px] text-[var(--ink-muted)] italic">
                          Note: {item.note}
                        </div>
                      )}
                      <div className="text-[10px] text-[var(--ink-muted)]">
                        Created: {formatGiftCodeDate(item.createdAt)}
                      </div>
                    </div>

                    {/* Action buttons */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleToggleRedemptions(item)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 text-[10px] font-bold text-[var(--ink-main)] hover:bg-black/5 cursor-pointer"
                      >
                        <History className="h-3 w-3" />
                        <span>History</span>
                        {isExpanded ? (
                          <ChevronUp className="h-3 w-3" />
                        ) : (
                          <ChevronDown className="h-3 w-3" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStartEdit(item)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 text-[10px] font-bold text-[var(--ink-main)] hover:bg-black/5 cursor-pointer"
                      >
                        <Edit3 className="h-3 w-3" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggle(item)}
                        disabled={togglingId === item.id}
                        className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2 text-[10px] font-bold cursor-pointer disabled:opacity-50 ${
                          item.isActive
                            ? 'border-amber-500/35 bg-amber-500/10 text-amber-800 hover:bg-amber-500/20'
                            : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20'
                        }`}
                      >
                        {togglingId === item.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Power className="h-3 w-3" />
                        )}
                        <span>{item.isActive ? 'Disable' : 'Enable'}</span>
                      </button>

                      {confirmDeleteId === item.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleConfirmDelete(item)}
                            disabled={deletingId === item.id}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-rose-600 px-2.5 text-[10px] font-bold text-white cursor-pointer disabled:opacity-50"
                          >
                            {deletingId === item.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <span>Confirm</span>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="inline-flex min-h-[32px] items-center rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 text-[10px] font-bold text-[var(--ink-muted)] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => canDelete && setConfirmDeleteId(item.id)}
                          disabled={!canDelete}
                          title={
                            canDelete
                              ? 'Delete unused gift code'
                              : 'Used codes cannot be deleted. Disable instead.'
                          }
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 text-[10px] font-bold text-rose-700 hover:bg-rose-500/20 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Usage progress bar */}
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10">
                    <div
                      className={`h-full rounded-full transition-all ${
                        pct >= 100
                          ? 'bg-rose-500'
                          : pct >= 75
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  {/* Expanded Redemption History */}
                  {isExpanded && (
                    <div className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] p-2.5 space-y-1.5">
                      <div className="text-[10px] font-extrabold uppercase tracking-wide text-[var(--ink-muted)]">
                        Redemption History ({item.usedCount})
                      </div>
                      {loadingHistoryId === item.id ? (
                        <div className="py-2 flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Loading history...</span>
                        </div>
                      ) : historyErr ? (
                        <div className="text-[11px] text-rose-600">{historyErr}</div>
                      ) : historyList.length === 0 ? (
                        <div className="text-[11px] text-[var(--ink-muted)]">
                          No redemptions yet for this code.
                        </div>
                      ) : (
                        <div className="max-h-52 overflow-y-auto divide-y divide-[var(--border-soft)]">
                          {historyList.map((r) => (
                            <div
                              key={r.id}
                              className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-[11px]"
                            >
                              <div className="min-w-0">
                                <span className="font-bold text-[var(--ink-main)]">
                                  {r.userName || r.userPhone || r.userEmail || r.userId}
                                </span>
                                {(r.userPhone || r.userEmail) && (
                                  <span className="ml-1.5 text-[10px] text-[var(--ink-muted)]">
                                    {r.userPhone || r.userEmail}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-3 shrink-0">
                                {typeof r.sliceIndex === 'number' && (
                                  <span className="rounded bg-purple-500/10 px-1.5 py-0.5 text-[10px] font-bold text-purple-700">
                                    #{r.sliceIndex + 1}
                                  </span>
                                )}
                                <span className="font-mono-num font-bold text-emerald-700">
                                  +{formatMmk(r.amountMmk)}
                                </span>
                                <span className="text-[10px] text-[var(--ink-muted)]">
                                  {formatGiftCodeDate(r.createdAt)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
