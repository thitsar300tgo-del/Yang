import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Ban,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  History,
  ImagePlus,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Wallet,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatMmk } from '../data/catalog';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import type { TelegramNotifyResult } from '../lib/supabaseStore';
import type {
  BannedUserRecord,
  PaymentAccount,
  RechargeFilter,
  RechargeRecord,
  UserAccount,
} from '../types/store';
import { formatAccountBannedMessage } from '../utils/ban';
import { compressImageToBlob, compressImageToDataUrl } from '../utils/imageHelper';

interface RechargeViewProps {
  user: UserAccount | null;
  banStatus?: BannedUserRecord | null;
  walletBalance: number;
  recharges: RechargeRecord[];
  paymentAccounts: PaymentAccount[];
  initialShowHistory?: boolean;
  isRefreshing?: boolean;
  onRefresh?: () => Promise<boolean> | void;
  onSubmitRecharge: (params: {
    amountMmk: number;
    provider: string;
    accountNumber: string;
    receiptFile?: File;
    precompressedBlob?: Blob;
    precompressedBlobPromise?: Promise<Blob>;
    screenshotPreview?: string;
    screenshotName?: string;
    clientRequestId?: string;
    onTelegramResult?: (result: TelegramNotifyResult) => void;
  }) => Promise<void> | void;
  onOpenPaymentGuide: (account: PaymentAccount) => void;
  onRequireLogin: () => void;
  onNotify: (msg: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
}

const PRESET_AMOUNTS = [5000, 10000, 20000, 50000, 100000];
const MIN_RECHARGE_MMK = 1000;
const MAX_RECHARGE_MMK = 50_000_000;
const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;

function isSupportedRechargeProvider(provider: string | undefined | null): boolean {
  if (!provider) return false;
  return /kbz|kpay|\bkp\b|wave|\bwv\b/i.test(provider.trim());
}

const RECHARGE_FILTERS: RechargeFilter[] = [
  'အားလုံး',
  'စစ်ဆေးဆဲ',
  'အတည်ပြုပြီး',
  'ပယ်ဖျက်ပြီး',
];

export function RechargeView({
  user,
  banStatus = null,
  walletBalance,
  recharges,
  paymentAccounts,
  initialShowHistory = false,
  isRefreshing = false,
  onRefresh,
  onSubmitRecharge,
  onOpenPaymentGuide,
  onRequireLogin,
  onNotify,
}: RechargeViewProps) {
  const safeRecharges = Array.isArray(recharges) ? recharges : [];
  const safePaymentAccounts = Array.isArray(paymentAccounts) ? paymentAccounts : [];
  const activeAccounts = safePaymentAccounts.filter((acc) => acc && acc.enabled !== false);
  const [showHistory, setShowHistory] = useState(initialShowHistory);
  const [statusFilter, setStatusFilter] = useState<RechargeFilter>('အားလုံး');
  const [searchQuery, setSearchQuery] = useState('');
  const [currency, setCurrency] = useState<'MMK'>('MMK');
  const [amountInput, setAmountInput] = useState('10000');
  const [selectedAccountId, setSelectedAccountId] = useState(
    activeAccounts[0]?.id || '',
  );
  const [failedLogoIds, setFailedLogoIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [receiptFile, setReceiptFile] = useState<File | undefined>(undefined);
  const [screenshotPreview, setScreenshotPreview] = useState<string | undefined>(undefined);
  const [screenshotName, setScreenshotName] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [telegramNotice, setTelegramNotice] = useState<{
    tone: 'error' | 'warn';
    message: string;
  } | null>(null);
  const [selectedRechargeDetail, setSelectedRechargeDetail] =
    useState<RechargeRecord | null>(null);
  const [receiptZoomed, setReceiptZoomed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const precompressedBlobRef = useRef<{ file: File; promise: Promise<Blob> } | null>(null);
  const previewObjectUrlRef = useRef<string | null>(null);
  const submitLockRef = useRef(false);
  const activeRequestIdRef = useRef<string | null>(null);
  const lastHistoryRefreshAtRef = useRef(0);

  // Sync open detail modal live when DB status/credited flag updates (e.g. RC-0094 -> ပြီးစီးပါပြီ)
  useEffect(() => {
    if (!selectedRechargeDetail) return;
    const latest = safeRecharges.find(
      (r) =>
        r &&
        (r.id === selectedRechargeDetail.id ||
          (r.rechargeNo && r.rechargeNo === selectedRechargeDetail.rechargeNo)),
    );
    if (
      latest &&
      (latest.status !== selectedRechargeDetail.status ||
        latest.credited !== selectedRechargeDetail.credited ||
        latest.reviewedBy !== selectedRechargeDetail.reviewedBy ||
        latest.adminNote !== selectedRechargeDetail.adminNote)
    ) {
      setSelectedRechargeDetail(latest);
    }
  }, [safeRecharges, selectedRechargeDetail]);

  // Refresh pending deposits when viewing Recharge history or returning to tab (throttled to avoid duplicate bursts)
  useEffect(() => {
    if (!onRefresh) return;
    const triggerRefresh = () => {
      const now = Date.now();
      if (now - lastHistoryRefreshAtRef.current < 2500) return;
      lastHistoryRefreshAtRef.current = now;
      void onRefresh();
    };
    if (showHistory) {
      triggerRefresh();
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        triggerRefresh();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [showHistory, onRefresh]);

  const filteredRecharges = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return safeRecharges.filter((item) => {
      if (!item) return false;
      if (statusFilter !== 'အားလုံး') {
        if (statusFilter === 'အတည်ပြုပြီး') {
          if (item.status !== 'အတည်ပြုပြီး' && item.status !== 'ပြီးစီးပါပြီ') {
            return false;
          }
        } else if (item.status !== statusFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        (item.rechargeNo || '').toLowerCase().includes(q) ||
        (item.provider || '').toLowerCase().includes(q) ||
        (item.accountNumber || '').toLowerCase().includes(q) ||
        String(item.amountMmk || '').includes(q)
      );
    });
  }, [safeRecharges, statusFilter, searchQuery]);

  useEffect(() => {
    setFailedLogoIds({});
  }, [paymentAccounts]);

  useEffect(() => {
    return () => {
      if (previewObjectUrlRef.current) {
        URL.revokeObjectURL(previewObjectUrlRef.current);
        previewObjectUrlRef.current = null;
      }
    };
  }, []);

  const selectedAccount =
    activeAccounts.find((a) => a.id === selectedAccountId) || activeAccounts[0];

  const clearPreviewState = () => {
    if (previewObjectUrlRef.current) {
      URL.revokeObjectURL(previewObjectUrlRef.current);
      previewObjectUrlRef.current = null;
    }
    precompressedBlobRef.current = null;
    setReceiptFile(undefined);
    setScreenshotPreview(undefined);
    setScreenshotName(undefined);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleCopyNumber = async (account: PaymentAccount) => {
    try {
      await navigator.clipboard.writeText(account.accountNumber);
      setCopiedId(account.id);
      onNotify(`${account.provider} (${account.accountNumber}) ကို Copy ကူးပြီးပါပြီ။`, 'success');
      window.setTimeout(() => setCopiedId((curr) => (curr === account.id ? null : curr)), 1800);
    } catch {
      onNotify(`Copy မအောင်မြင်ပါ - ${account.accountNumber}`, 'warn');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type || !file.type.startsWith('image/')) {
      const msg = 'ကျေးဇူးပြု၍ Image ဖိုင် (PNG/JPG/WEBP) သာ ရွေးချယ်ပါ။';
      setSubmitError(msg);
      onNotify(msg, 'warn');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size <= 0) {
      const msg = 'ရွေးချယ်ထားသော ပုံဖိုင် ပျက်စီးနေပါသည်။ အခြားပုံ ပြန်ရွေးပါ။';
      setSubmitError(msg);
      onNotify(msg, 'warn');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      const msg = 'ပြေစာပုံ အရွယ်အစား ကြီးလွန်းနေပါသည် (အများဆုံး 10MB သာ)။';
      setSubmitError(msg);
      onNotify(msg, 'warn');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    try {
      setSubmitError(null);
      if (previewObjectUrlRef.current) {
        URL.revokeObjectURL(previewObjectUrlRef.current);
        previewObjectUrlRef.current = null;
      }
      setReceiptFile(file);
      if (isSupabaseConfigured) {
        const objectUrl = URL.createObjectURL(file);
        previewObjectUrlRef.current = objectUrl;
        setScreenshotPreview(objectUrl);
        // Start background compression immediately while user reviews/taps Submit
        const compressPromise = compressImageToBlob(file, 840);
        // Prevent unhandledrejection before handleSubmit awaits this promise
        compressPromise.catch(() => {});
        precompressedBlobRef.current = {
          file,
          promise: compressPromise,
        };
      } else {
        precompressedBlobRef.current = null;
        const previewUrl = await compressImageToDataUrl(file);
        setScreenshotPreview(previewUrl);
      }
      setScreenshotName(file.name);
      activeRequestIdRef.current = null;
      onNotify('ငွေလွှဲပြေစာ Screenshot ထည့်သွင်းပြီးပါပြီ။', 'success');
    } catch {
      const msg = 'ပုံဖတ်ရှုရာတွင် အမှားဖြစ်ပေါ်ပါသည်။ PNG သို့မဟုတ် JPG ပုံဖြင့် ပြန်စမ်းပါ။';
      setSubmitError(msg);
      onNotify(msg, 'error');
      clearPreviewState();
    }
  };

  const isAccountBanned = Boolean(user && banStatus?.isActive);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || submitLockRef.current) return;
    setSubmitError(null);

    if (!user) {
      const msg = 'ငွေဖြည့်သွင်းရန် အကောင့်အရင် ဝင်ရောက်ပေးပါ။';
      setSubmitError(msg);
      onNotify(msg, 'warn');
      onRequireLogin();
      return;
    }

    if (isAccountBanned) {
      const msg = formatAccountBannedMessage(banStatus?.reason);
      setSubmitError(msg);
      onNotify(msg, 'error');
      return;
    }

    const cleanedAmountStr = amountInput.replace(/,/g, '').trim();
    if (!cleanedAmountStr || !/^\d+(\.\d+)?$/.test(cleanedAmountStr)) {
      const msg = 'ငွေပမာဏကို မှန်ကန်သော ဂဏန်းဖြင့် ထည့်သွင်းပါ (ဥပမာ - 10000)။';
      setSubmitError(msg);
      onNotify(msg, 'warn');
      return;
    }
    const numericAmount = Math.round(Number(cleanedAmountStr));
    if (!Number.isFinite(numericAmount) || numericAmount < MIN_RECHARGE_MMK) {
      const msg = `အနည်းဆုံး ${MIN_RECHARGE_MMK.toLocaleString('en-US')} MMK မှစတင်၍ ဖြည့်သွင်းနိုင်ပါသည်။`;
      setSubmitError(msg);
      onNotify(msg, 'warn');
      return;
    }
    if (numericAmount > MAX_RECHARGE_MMK) {
      const msg = `တစ်ကြိမ်လျှင် အများဆုံး ${MAX_RECHARGE_MMK.toLocaleString('en-US')} MMK အထိသာ ဖြည့်သွင်းနိုင်ပါသည်။`;
      setSubmitError(msg);
      onNotify(msg, 'warn');
      return;
    }

    if (!selectedAccount) {
      const msg = 'လက်ရှိ ငွေဖြည့်နိုင်သော Payment Account (KBZPay / WavePay) မရှိသေးပါ။';
      setSubmitError(msg);
      onNotify(msg, 'warn');
      return;
    }

    if (!isSupportedRechargeProvider(selectedAccount.provider)) {
      const msg = 'KBZPay သို့မဟုတ် WavePay ငွေပေးချေမှု နည်းလမ်းကိုသာ ရွေးချယ်ပါ။';
      setSubmitError(msg);
      onNotify(msg, 'warn');
      return;
    }

    const accountDigits = (selectedAccount.accountNumber || '').replace(/[^0-9]/g, '');
    if (accountDigits.length < 6) {
      const msg = 'ရွေးချယ်ထားသော ဖုန်းနံပါတ် / အကောင့်နံပါတ် မပြည့်စုံပါ။';
      setSubmitError(msg);
      onNotify(msg, 'warn');
      return;
    }

    if (!screenshotPreview && !receiptFile) {
      const msg = 'ငွေလွှဲပြေစာ Screenshot ပုံကို Upload တင်ပေးပါ။';
      setSubmitError(msg);
      onNotify(msg, 'warn');
      return;
    }

    if (receiptFile) {
      if (!receiptFile.type || !receiptFile.type.startsWith('image/')) {
        const msg = 'ကျေးဇူးပြု၍ Image ဖိုင် (PNG/JPG/WEBP) သာ Upload တင်ပါ။';
        setSubmitError(msg);
        onNotify(msg, 'warn');
        return;
      }
      if (receiptFile.size > MAX_RECEIPT_BYTES) {
        const msg = 'ပြေစာပုံ အရွယ်အစား ကြီးလွန်းနေပါသည် (အများဆုံး 10MB သာ)။';
        setSubmitError(msg);
        onNotify(msg, 'warn');
        return;
      }
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    setTelegramNotice(null);
    const requestId =
      activeRequestIdRef.current ||
      `rec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    activeRequestIdRef.current = requestId;

    try {
      const precompressedBlobPromise =
        receiptFile && precompressedBlobRef.current?.file === receiptFile
          ? precompressedBlobRef.current.promise
          : undefined;

      await onSubmitRecharge({
        amountMmk: numericAmount,
        provider: selectedAccount.provider.trim(),
        accountNumber: selectedAccount.accountNumber.trim(),
        receiptFile,
        precompressedBlobPromise,
        screenshotPreview,
        screenshotName,
        clientRequestId: requestId,
        onTelegramResult: (tgResult) => {
          if (!tgResult.ok) {
            setTelegramNotice({
              tone: 'error',
              message: `Telegram Notification Error: ${tgResult.error || 'Telegram Bot ဆီသို့ မပို့နိုင်ပါ။'}`,
            });
          } else if (tgResult.fallbackToText) {
            setTelegramNotice({
              tone: 'warn',
              message: `Telegram သို့ စာသား + Receipt link ဖြင့် ပို့ပြီးပါပြီ (Photo fallback: ${tgResult.warning || 'receipt URL unreachable'})`,
            });
          }
        },
      });

      activeRequestIdRef.current = null;
      lastHistoryRefreshAtRef.current = Date.now();
      setSubmitError(null);
      clearPreviewState();
      setShowHistory(true);
    } catch (err) {
      const rawMsg =
        err instanceof Error && err.message
          ? err.message
          : typeof err === 'object' &&
              err !== null &&
              'message' in err &&
              typeof (err as { message: unknown }).message === 'string'
            ? (err as { message: string }).message
            : typeof err === 'string'
              ? err
              : 'Unknown error';
      const friendlyMsg = /500|internal server error/i.test(rawMsg)
        ? 'ဆာဗာခဏ အဆင်မပြေဖြစ်နေပါသည်။ ခဏအကြာတွင် ပြန်လည်စမ်းသပ်ပါ။'
        : rawMsg;
      const fullMessage = `ငွေဖြည့်သွင်းမှု တင်သွင်းရာတွင် အမှားဖြစ်ပေါ်ပါသည်။ (${friendlyMsg})`;
      setSubmitError(fullMessage);
      onNotify(fullMessage, 'error');
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Wallet Summary & View Toggle */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 shadow-[var(--theme-card-shadow)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] text-[var(--ink-muted)] font-medium">
              Current Wallet Balance
            </div>
            <div className="font-mono-num text-base font-extrabold text-[var(--ink-main)]">
              {formatMmk(walletBalance)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 bg-[var(--bg-subtle)] border border-[var(--border-soft)] rounded-xl">
          <button
            type="button"
            onClick={() => setShowHistory(false)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              !showHistory
                ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
            }`}
          >
            Recharge
          </button>
          <button
            type="button"
            onClick={() => setShowHistory(true)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              showHistory
                ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>History ({safeRecharges.length})</span>
          </button>
        </div>
      </div>

      {isAccountBanned && (
        <div
          role="alert"
          className="rounded-2xl bg-red-50 border border-red-300 p-3.5 flex items-start gap-2.5 text-red-800 shadow-xs"
        >
          <Ban className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <div className="text-xs font-extrabold text-red-700">
              Account Banned — ငွေဖြည့်သွင်းမှု (Recharge) ပိတ်ပင်ထားပါသည်
            </div>
            <p className="text-[11px] leading-relaxed">
              {formatAccountBannedMessage(banStatus?.reason)}
            </p>
          </div>
        </div>
      )}

      {showHistory ? (
        /* Recharge History View */
        <section aria-label="Recharge history" className="space-y-3">
          {telegramNotice && (
            <div
              role="alert"
              className={`flex items-start justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs font-medium break-words ${
                telegramNotice.tone === 'error'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-[#fffbeb] border-[#f59e0b] text-[#92400e]'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed min-w-0 flex-1 break-words">
                  {telegramNotice.message}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setTelegramNotice(null)}
                aria-label="Dismiss Telegram notice"
                className="w-6 h-6 rounded-lg flex items-center justify-center opacity-70 hover:opacity-100 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Status Filter Chips, Search & Refresh */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 p-1 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl overflow-x-auto">
              {RECHARGE_FILTERS.map((filter) => {
                const active = statusFilter === filter;
                return (
                  <button
                    key={filter}
                    type="button"
                    onClick={() => setStatusFilter(filter)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)]'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                    }`}
                  >
                    {filter === 'အတည်ပြုပြီး' ? 'ပြီးစီးပါပြီ' : filter}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 sm:w-auto">
              <div className="relative flex-1 flex items-center bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl px-3 py-2 sm:w-52 focus-within:border-[var(--border-strong)]">
                <Search className="w-3.5 h-3.5 text-[var(--ink-soft)] mr-2 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="RC-0001 or Payment..."
                  aria-label="Search recharges by code or payment method"
                  className="w-full bg-transparent border-none outline-none text-xs text-[var(--ink-main)] placeholder:text-[var(--ink-soft)]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear recharge search"
                    className="text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {onRefresh && (
                <button
                  type="button"
                  onClick={() => {
                    void onRefresh();
                  }}
                  disabled={isRefreshing}
                  aria-label="Refresh recharge history"
                  title="Recharge status ပြန်စစ်မည်"
                  className="min-h-[34px] px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] hover:bg-[var(--bg-subtle)] text-xs font-bold text-[var(--ink-muted)] hover:text-[var(--ink-main)] inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-[var(--theme-accent-text)] ${isRefreshing ? 'animate-spin' : ''}`}
                  />
                  <span>{isRefreshing ? 'စစ်နေ...' : 'Refresh'}</span>
                </button>
              )}
            </div>
          </div>

          {filteredRecharges.length === 0 ? (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-8 text-center">
              <History className="w-8 h-8 text-[var(--theme-accent-text)] mx-auto mb-2 opacity-80" />
              <p className="text-xs font-bold text-[var(--ink-main)]">
                {safeRecharges.length === 0
                  ? 'Recharge မှတ်တမ်း မရှိသေးပါ'
                  : 'ရွေးချယ်ထားသော စစ်ထုတ်မှုနှင့် ကိုက်ညီသော Recharge မှတ်တမ်း မတွေ့ပါ'}
              </p>
              <p className="text-[11px] text-[var(--ink-muted)] mt-1">
                {safeRecharges.length === 0
                  ? activeAccounts.length > 0
                    ? `${activeAccounts.map((a) => a.provider).join(', ')} ဖြင့် ငွေဖြည့်သွင်းနိုင်ပါသည်။`
                    : 'ငွေဖြည့်သွင်းရန် Payment Account များကို မကြာမီ ထည့်သွင်းပေးပါမည်။'
                  : 'မှတ်တမ်းအားလုံးကို ပြန်ကြည့်ရန် အောက်ပါခလုတ်ကို နှိပ်ပါ။'}
              </p>
              {safeRecharges.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setShowHistory(false)}
                  className="mt-3 px-4 py-2 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold cursor-pointer"
                >
                  ငွေဖြည့်သွင်းမည်
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('အားလုံး');
                    setSearchQuery('');
                  }}
                  className="mt-3 px-4 py-2 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold cursor-pointer"
                >
                  အားလုံးပြန်ကြည့်မည်
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredRecharges.map((item) => {
                const isConfirmed =
                  item.status === 'အတည်ပြုပြီး' || item.status === 'ပြီးစီးပါပြီ';
                const isRejected = item.status === 'ပယ်ဖျက်ပြီး';
                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setReceiptZoomed(false);
                      setSelectedRechargeDetail(item);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setReceiptZoomed(false);
                        setSelectedRechargeDetail(item);
                      }
                    }}
                    aria-label={`View receipt and details for ${item.rechargeNo}`}
                    className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 shadow-[var(--theme-card-shadow)] hover:border-[var(--border-strong)] active:scale-[0.99] transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {item.screenshotPreview ? (
                        <img
                          src={item.screenshotPreview}
                          alt={`Slip for ${item.rechargeNo}`}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-xl object-cover border border-[var(--border-soft)] shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] text-[var(--theme-accent-text)] flex items-center justify-center shrink-0">
                          <Eye className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs font-bold text-[var(--ink-main)]">
                          <span className="font-mono-num">{item.rechargeNo}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.provider}</span>
                        </div>
                        <div className="font-mono-num text-sm font-extrabold text-[var(--theme-accent-text)] mt-0.5">
                          +{formatMmk(item.amountMmk)}
                        </div>
                        <div className="text-[11px] text-[var(--ink-muted)] mt-0.5 font-mono-num">
                          {item.createdAt}
                        </div>
                        <div className="text-[10px] text-[var(--ink-muted)]/85 mt-0.5 font-mono-num">
                          ID: {item.rechargeNo} · status:{' '}
                          {isConfirmed ? 'approved' : isRejected ? 'rejected' : 'pending'} · credited:{' '}
                          {String(Boolean(item.credited))}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col sm:items-end justify-between gap-1 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--border-soft)]">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-bold ${
                          isConfirmed
                            ? 'text-[#15803d]'
                            : isRejected
                              ? 'text-red-600'
                              : 'text-[#b45309]'
                        }`}
                      >
                        {isConfirmed ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : isRejected ? (
                          <XCircle className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        <span>{isConfirmed ? 'ပြီးစီးပါပြီ' : item.status}</span>
                      </span>

                      <span
                        className={`text-[11px] max-w-[230px] sm:text-right truncate ${
                          isRejected ? 'text-red-700 font-medium' : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {isConfirmed
                          ? 'ပြီးစီးပါပြီ — Wallet ထဲသို့ ထည့်သွင်းပြီးပါပြီ'
                          : isRejected
                            ? item.adminNote
                              ? `အကြောင်းပြချက်: ${item.adminNote}`
                              : 'ငွေဖြည့်သွင်းမှု ပယ်ဖျက်ထားပါသည်'
                            : 'Admin စစ်ဆေးနေပါသည်'}
                      </span>

                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--theme-accent-text)]">
                        <Eye className="w-3 h-3" />
                        <span>ပြေစာပုံ ကြည့်ရန် (Tap)</span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        /* Recharge Form */
        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Column: Currency, Amount & Payment Accounts */}
          <div className="lg:col-span-7 space-y-4">
            {/* Currency & Amount Input */}
            <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 shadow-[var(--theme-card-shadow)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="recharge-amount"
                  className="text-xs font-bold text-[var(--ink-main)]"
                >
                  Top-Up Amount (ငွေပမာဏ)
                </label>
                <select
                  aria-label="Currency selector"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as 'MMK')}
                  className="px-2.5 py-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs font-bold text-[var(--ink-main)] outline-none"
                >
                  <option value="MMK">MMK (Myanmar Kyat)</option>
                </select>
              </div>

              <div className="relative flex items-center">
                <input
                  id="recharge-amount"
                  type="number"
                  min={1000}
                  step="any"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="ဥပမာ - 10000"
                  className="w-full px-3.5 py-2.5 pr-16 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] font-mono-num text-sm font-bold text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                />
                <span className="absolute right-3.5 text-xs font-bold text-[var(--ink-muted)]">
                  MMK
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {PRESET_AMOUNTS.map((preset) => {
                  const active = Number(amountInput) === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmountInput(String(preset))}
                      className={`px-2.5 py-1.5 rounded-lg font-mono-num text-[11px] font-bold transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)] border border-[var(--border-soft)] hover:text-[var(--ink-main)]'
                      }`}
                    >
                      {preset.toLocaleString('en-US')}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Payment Accounts */}
            <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 shadow-[var(--theme-card-shadow)] space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-[var(--ink-main)]">
                  Payment Accounts (ငွေလွှဲရန် အကောင့်များ)
                </h2>
                <span className="text-[11px] text-[var(--ink-muted)]">Tap to select</span>
              </div>

              <div className="space-y-2">
                {activeAccounts.length === 0 ? (
                  <div className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-dashed border-[var(--border-strong)] text-center text-xs text-[var(--ink-muted)]">
                    လက်ရှိ အသုံးပြုနိုင်သော Payment Account မရှိသေးပါ။
                  </div>
                ) : (
                  activeAccounts.map((acc) => {
                    const isSelected = selectedAccount?.id === acc.id;
                    const isCopied = copiedId === acc.id;
                    return (
                      <div
                        key={acc.id}
                        onClick={() => setSelectedAccountId(acc.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedAccountId(acc.id);
                          }
                        }}
                        className={`p-3 rounded-xl border transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-[var(--bg-subtle)] border-[var(--theme-accent-text)] ring-1 ring-[var(--border-strong)] shadow-xs'
                            : 'bg-[var(--bg-surface)] border-[var(--border-soft)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1 basis-[175px]">
                            {acc.logoUrl && !failedLogoIds[acc.id] ? (
                              <div className="w-10 h-10 rounded-lg border border-[var(--border-soft)] bg-white/95 p-0.5 flex items-center justify-center overflow-hidden shrink-0 shadow-2xs">
                                <img
                                  src={acc.logoUrl}
                                  alt={`${acc.provider} logo`}
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setFailedLogoIds((prev) => ({
                                      ...prev,
                                      [acc.id]: true,
                                    }))
                                  }
                                  className="w-full h-full object-contain rounded-lg"
                                />
                              </div>
                            ) : (
                              <span
                                className={`min-w-[44px] h-10 px-2 rounded-lg border text-[10px] font-extrabold flex items-center justify-center shrink-0 ${acc.brandBg} ${acc.brandText}`}
                              >
                                {acc.shortCode}
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-[var(--ink-main)] truncate">
                                {acc.provider} · {acc.accountName}
                              </div>
                              <div className="font-mono-num text-xs font-bold text-[var(--theme-accent-text)] truncate">
                                {acc.accountNumber}
                              </div>
                            </div>
                          </div>

                          <div
                            className="flex items-center gap-1.5 shrink-0 ml-auto"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleCopyNumber(acc)}
                              className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[11px] font-bold text-[var(--ink-main)] hover:bg-[var(--bg-subtle)] cursor-pointer whitespace-nowrap"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="w-3 h-3 text-[#15803d]" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3 text-[var(--theme-accent-text)]" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => onOpenPaymentGuide(acc)}
                              aria-label={`${acc.provider} transfer guide`}
                              className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-pill)] text-[11px] font-bold text-[var(--bg-pill-ink)] hover:brightness-95 cursor-pointer whitespace-nowrap"
                            >
                              <BookOpen className="w-3 h-3" />
                              <span>Guide</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Screenshot Upload & Submit */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 shadow-[var(--theme-card-shadow)] space-y-3">
              <div>
                <h2 className="text-xs font-bold text-[var(--ink-main)]">
                  Payment Screenshot (ငွေလွှဲပြေစာ)
                </h2>
                <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                  {selectedAccount
                    ? `${selectedAccount.provider} (${selectedAccount.accountNumber}) သို့ လွှဲပြီးကြောင်း Screenshot တင်ပါ။`
                    : 'ငွေလွှဲရန် Payment Account ကို ဦးစွာရွေးချယ်ပါ။'}
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
                id="recharge-slip-input"
              />

              {screenshotPreview ? (
                <div className="relative rounded-xl overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-subtle)]">
                  <img
                    src={screenshotPreview}
                    alt="Uploaded payment slip preview"
                    referrerPolicy="no-referrer"
                    className="w-full max-h-56 object-contain bg-black/5"
                  />
                  <div className="p-2.5 bg-[var(--bg-surface)] border-t border-[var(--border-soft)] flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[var(--ink-muted)] truncate">
                      {screenshotName || 'payment-slip.jpg'}
                    </span>
                    <button
                      type="button"
                      onClick={clearPreviewState}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 text-red-700 text-[11px] font-bold hover:bg-red-100 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              ) : (
                <label
                  htmlFor="recharge-slip-input"
                  className="flex flex-col items-center justify-center gap-2 py-8 px-4 rounded-xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:border-[var(--theme-accent-text)] transition-colors cursor-pointer text-center"
                >
                  <div className="w-10 h-10 rounded-full bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] flex items-center justify-center">
                    <ImagePlus className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[var(--ink-main)]">
                      Tap to Upload Screenshot
                    </div>
                    <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                      PNG, JPG ငွေလွှဲပြေစာပုံ ရွေးချယ်ပါ
                    </div>
                  </div>
                </label>
              )}

              {submitError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2.5 text-xs text-red-700 font-medium break-words"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{submitError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={!selectedAccount || isSubmitting || isAccountBanned}
                className="w-full h-11 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold inline-flex items-center justify-center gap-2 shadow-sm hover:brightness-95 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed transition-all cursor-pointer"
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isAccountBanned ? (
                  <Ban className="w-4 h-4" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                <span>
                  {isAccountBanned
                    ? 'Account Banned'
                    : isSubmitting
                      ? 'Submitting...'
                      : 'Submit Recharge Request'}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Recharge Receipt Image & ID Detail Modal */}
      {selectedRechargeDetail && (() => {
        const detail =
          safeRecharges.find((r) => r.id === selectedRechargeDetail.id) ||
          selectedRechargeDetail;
        const isConfirmed =
          detail.status === 'အတည်ပြုပြီး' || detail.status === 'ပြီးစီးပါပြီ';
        const isRejected = detail.status === 'ပယ်ဖျက်ပြီး';
        const numericId = (detail.rechargeNo || '').replace(/^RC-/i, '');
        const defaultRejectedText =
          'ငွေဖြည့်သွင်းမှု အချက်အလက် မကိုက်ညီပါသဖြင့် ပယ်ဖျက်ထားပါသည်။';
        const hasCustomRejectReason =
          Boolean(detail.adminNote) && detail.adminNote !== defaultRejectedText;

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="recharge-detail-title"
            onClick={() => setSelectedRechargeDetail(null)}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[430px] sm:max-w-lg bg-[var(--bg-page)] rounded-t-3xl sm:rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            >
              <div className="sm:hidden w-10 h-1.5 bg-[var(--border-strong)] rounded-full mx-auto mt-2.5" />

              {/* Modal Header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-soft)] bg-[var(--bg-surface)] shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2
                      id="recharge-detail-title"
                      className="text-sm font-bold text-[var(--ink-main)] font-mono-num truncate"
                    >
                      {detail.rechargeNo}
                    </h2>
                    <span className="px-2 py-0.5 rounded-md bg-[var(--bg-pill)] text-[var(--bg-pill-ink)] font-mono-num text-[10px] font-extrabold">
                      ID #{numericId}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--ink-muted)] truncate">
                    {detail.provider} · {detail.createdAt}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRechargeDetail(null)}
                  aria-label="Close receipt modal"
                  className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-4 overflow-y-auto space-y-3.5">
                {/* Summary Strip */}
                <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[10px] font-bold text-[var(--ink-muted)]">
                        Recharge Amount
                      </div>
                      <div className="font-mono-num text-lg font-extrabold text-[var(--theme-accent-text)]">
                        +{formatMmk(detail.amountMmk)}
                      </div>
                    </div>

                    <div className="text-right">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                          isConfirmed
                            ? 'bg-emerald-50 text-[#15803d] border border-emerald-200'
                            : isRejected
                              ? 'bg-red-50 text-red-600 border border-red-200'
                              : 'bg-[var(--bg-pill)] text-[var(--bg-pill-ink)] border border-[var(--border-strong)]'
                        }`}
                      >
                        {isConfirmed ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : isRejected ? (
                          <XCircle className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        <span>{isConfirmed ? 'ပြီးစီးပါပြီ' : detail.status}</span>
                      </span>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-[var(--border-soft)] grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <div className="text-[10px] text-[var(--ink-soft)]">Payment Method</div>
                      <div className="font-bold text-[var(--ink-main)]">{detail.provider}</div>
                      <div className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                        {detail.accountNumber}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--ink-soft)]">Exact ID &amp; Date</div>
                      <div className="font-mono-num font-bold text-[var(--ink-main)]">
                        {detail.rechargeNo} ({numericId})
                      </div>
                      <div className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                        {detail.createdAt}
                      </div>
                    </div>
                  </div>

                  <div
                    className={`text-xs rounded-xl px-3.5 py-2.5 border leading-relaxed ${
                      isConfirmed
                        ? 'bg-emerald-50/70 border-emerald-200 text-[#15803d] font-bold'
                        : isRejected
                          ? 'bg-red-50/70 border-red-200 text-red-700 font-bold'
                          : 'text-[11px] text-[var(--ink-muted)] bg-[var(--bg-subtle)] border-[var(--border-soft)]'
                    }`}
                  >
                    {isConfirmed
                      ? 'ပြီးစီးပါပြီ — Wallet ထဲသို့ ငွေထည့်သွင်း ပြီးစီးပါပြီ။'
                      : isRejected
                        ? hasCustomRejectReason
                          ? `ပယ်ဖျက်ပြီး — အကြောင်းပြချက်: ${detail.adminNote}`
                          : `ပယ်ဖျက်ပြီး — ${defaultRejectedText}`
                        : 'Admin စစ်ဆေးနေပါသည် — အတည်ပြုပြီးပါက Wallet ထဲသို့ ငွေထည့်သွင်းပေးပါမည်။'}
                    {(detail.provider || detail.reviewedBy || detail.reviewedAtIso) && (
                      <div className="text-[10px] font-medium opacity-80 mt-1.5 pt-1 border-t border-current/15 font-mono-num">
                        Wallet: {/wave|wv\b/i.test(detail.provider) ? 'WavePay' : /kbz|kpay|\bkp\b/i.test(detail.provider) ? 'KBZPay' : detail.provider}
                        {detail.reviewedBy
                          ? ` · ${detail.reviewedBy === 'admin_panel' ? 'Admin Panel' : `Telegram (${detail.reviewedBy.replace(/^\[PROCESSING\]\s*/i, '').replace(/\s*\[WALLET_OK\]\s*/gi, ' ').trim()})`}`
                          : ''}
                        {detail.reviewedAtIso
                          ? ` · ${new Date(detail.reviewedAtIso).toLocaleString()}`
                          : ''}
                      </div>
                    )}
                    <div className="text-[10px] font-semibold opacity-80 mt-1 font-mono-num">
                      ID: {detail.rechargeNo} · status:{' '}
                      {isConfirmed ? 'approved' : isRejected ? 'rejected' : 'pending'} · credited:{' '}
                      {String(Boolean(detail.credited))}
                    </div>
                  </div>
                </div>

                {/* Uploaded Payment Receipt Image */}
                <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[var(--ink-main)]">
                      {detail.provider === 'Admin Added'
                        ? 'Admin Added (Wallet Top-Up Record)'
                        : 'Payment Receipt Image (ပြေစာပုံ)'}
                    </div>
                    {detail.screenshotPreview && (
                      <button
                        type="button"
                        onClick={() => setReceiptZoomed((z) => !z)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg-pill)] text-[var(--bg-pill-ink)] text-[11px] font-bold hover:brightness-95 cursor-pointer"
                      >
                        {receiptZoomed ? (
                          <>
                            <ZoomOut className="w-3.5 h-3.5" />
                            <span>Fit View</span>
                          </>
                        ) : (
                          <>
                            <ZoomIn className="w-3.5 h-3.5" />
                            <span>Zoom In</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {detail.screenshotPreview ? (
                    <div
                      onClick={() => setReceiptZoomed((z) => !z)}
                      className={`rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] max-h-[50vh] cursor-zoom-in ${
                        receiptZoomed ? 'overflow-auto cursor-zoom-out' : 'overflow-hidden flex items-center justify-center'
                      }`}
                    >
                      <img
                        src={detail.screenshotPreview}
                        alt={`Receipt image for ${detail.rechargeNo}`}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className={
                          receiptZoomed
                            ? 'w-[175%] max-w-none h-auto block'
                            : 'w-full max-h-[48vh] object-contain block'
                        }
                      />
                    </div>
                  ) : detail.provider === 'Admin Added' ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-center space-y-1">
                      <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto" />
                      <p className="text-xs font-bold text-emerald-900">
                        Admin Added — တိုက်ရိုက် ငွေပေါင်းထည့်ပေးထားပါသည်
                      </p>
                      <p className="text-[11px] text-emerald-700">
                        {detail.adminNote || 'Admin မှ Customer Wallet ထဲသို့ ငွေပမာဏ တိုက်ရိုက် ပေါင်းထည့်ပေးထားသော မှတ်တမ်း ဖြစ်ပါသည်။'}
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)] p-6 text-center space-y-1">
                      <ImagePlus className="w-6 h-6 text-[var(--theme-accent-text)] mx-auto opacity-75" />
                      <p className="text-xs font-bold text-[var(--ink-main)]">
                        ပြေစာပုံ (Screenshot) သိမ်းဆည်းထားခြင်း မရှိပါ
                      </p>
                      <p className="text-[11px] text-[var(--ink-muted)]">
                        No receipt image was attached to {detail.rechargeNo}.
                      </p>
                    </div>
                  )}

                  {detail.screenshotName && detail.provider !== 'Admin Added' && (
                    <div className="text-[10px] text-[var(--ink-soft)] truncate">
                      File: {detail.screenshotName}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedRechargeDetail(null)}
                  className="w-full h-11 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold hover:brightness-95 cursor-pointer"
                >
                  ပိတ်မည် (Close)
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
