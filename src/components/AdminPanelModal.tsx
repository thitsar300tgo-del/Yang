import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Ban,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Cloud,
  CloudOff,
  Coins,
  Copy,
  Crown,
  Disc3,
  Edit3,
  Eye,
  EyeOff,
  Gamepad2,
  Gift,
  Headphones,
  ImagePlus,
  KeyRound,
  Landmark,
  Layers,
  Lock,
  Megaphone,
  MessageCircle,
  MinusCircle,
  Newspaper,
  Palette,
  Phone,
  Plus,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
  Target,
  Trash2,
  UserCircle2,
  UserX,
  Wallet,
  WalletCards,
  X,
  XCircle,
} from 'lucide-react';
import {
  PAYMENT_THEME_PRESETS,
  SHOP_CONTACT,
  formatMmk,
} from '../data/catalog';
import {
  SUPABASE_SETUP_GUIDE,
  dataUrlToBlob,
  isSupabaseConfigured,
  uploadReceiptToStorage,
} from '../lib/supabaseClient';
import { AdminErrorInspector } from './ErrorFixHelper';
import {
  copyTextToClipboard,
  formatErrorForAiFix,
  useCapturedErrors,
} from '../utils/errorCapture';
import type {
  AvatarPreset,
  BannedUserRecord,
  CustomerWalletRecord,
  CustomSupportChannel,
  GameInputMode,
  GameItem,
  GameLookupCode,
  GamePackage,
  MainBannerCard,
  MainBannerSettings,
  NewsEventItem,
  OrderRecord,
  PaymentAccount,
  PromoSlide,
  RechargeRecord,
  ReferralRecord,
  ReferralSettings,
  ServerRegion,
  ShopSettings,
  SpinDepositRule,
  SpinWheelSegment,
  SpinWheelSettings,
  TelegramWebhookStatus,
  TopReferrerSummary,
  GiftCodeFormInput,
  GiftCodeRecord,
  GiftCodeRedemptionRecord,
  UserAccount,
  UserWarningLevel,
  UserWarningRecord,
  VipBadgeColor,
  VipClaimRecord,
  VipTier,
  HubSpinHistoryRecord,
  HubSpinSegment,
  SpinChanceAccountSummary,
  SpinChanceGrantRecord,
} from '../types/store';
import {
  DEFAULT_BAN_REASON,
  matchesBannedRecord,
} from '../utils/ban';
import {
  DEFAULT_WARNING_REASON,
  QUICK_WARNING_REASONS,
  getWarningLevelLabel,
  getWarningShortBadge,
  matchesWarningRecord,
} from '../utils/warning';
import { normalizePhone } from '../utils/phone';
import { compressImageToDataUrl, compressLogoToDataUrl } from '../utils/imageHelper';
import {
  DEFAULT_SPIN_DEPOSIT_RULES,
  DEFAULT_SPIN_WHEEL_SETTINGS,
  SPIN_WHEEL_COLOR_PALETTE,
  getActiveSpinSegments,
  sanitizeHexColor,
  sanitizeSpinDepositRules,
} from '../utils/spinWheel';
import {
  DEFAULT_CLASSIC_THEME_HEX,
  LUXURY_THEME_PALETTE,
  getStoreThemeDisplayName,
  getStoreThemeOption,
  normalizeStoreThemeHex,
} from '../utils/storeTheme';
import { resolveChannelHref, resolveSupportContact, sanitizeExternalUrl } from '../utils/supportContact';
import {
  PRESET_SECTION_HEADINGS,
  collectGameSectionHeadings,
  inferPackageCategoryFromHeading,
  resolvePackageSectionHeading,
} from '../utils/catalogHeadings';
import { VIP_COLOR_PRESETS, getVipColorPreset } from '../utils/vip';
import {
  DEFAULT_MAIN_BANNER,
  clampBannerIntervalSeconds,
  resolveMainBannerSettings,
  resolveNewsEvents,
} from '../utils/newsAndBanner';
import {
  BANNER_SEASON_OPTIONS,
  detectBannerSeason,
  normalizeBannerSeasonSetting,
  type BannerSeasonSetting,
} from '../utils/seasonalOverlay';
import {
  GAME_INPUT_MODE_OPTIONS,
  GAME_LOOKUP_CODE_OPTIONS,
  formatOrderAccountValue,
  getDefaultLabelsForInputMode,
  resolveGameInputConfig,
} from '../utils/gameInput';
import { AdminAvatarManagerPanel } from './AdminAvatarManagerPanel';
import { AdminReferralManagerPanel } from './AdminReferralManagerPanel';
import { SpinWheelSvg } from './SpinWheelWidget';

const AdminGamesHubPanel = lazy(() =>
  import('./AdminGamesHubPanel').then((m) => ({ default: m.AdminGamesHubPanel })),
);
const AdminGiftCodesPanel = lazy(() =>
  import('./AdminGiftCodesPanel').then((m) => ({ default: m.AdminGiftCodesPanel })),
);
const SeasonalManagerPanel = lazy(() =>
  import('./SeasonalManagerPanel').then((m) => ({ default: m.SeasonalManagerPanel })),
);

interface AdminPanelModalProps {
  isOpen: boolean;
  isSyncingCloud?: boolean;
  adminSyncError?: string | null;
  adminServiceRoleConfigured?: boolean;
  recharges: RechargeRecord[];
  orders: OrderRecord[];
  shopSettings: ShopSettings;
  games: GameItem[];
  paymentAccounts: PaymentAccount[];
  promoSlides: PromoSlide[];
  onClose: () => void;
  onRefreshCloud?: () => Promise<boolean>;
  onUnlockAdmin?: (pin: string) => Promise<boolean> | void;
  onLockAdmin?: () => void;
  onVerifyAdminPin: (candidate: string) => Promise<boolean>;
  onApproveRecharge: (rechargeId: string) => Promise<void> | void;
  onRejectRecharge: (rechargeId: string, reason?: string) => Promise<void> | void;
  onApproveOrder: (orderId: string) => Promise<void> | void;
  onProcessOrder?: (orderId: string) => Promise<void> | void;
  onRejectOrder: (orderId: string, reason?: string) => Promise<void> | void;
  onUpdateShopSettings: (patch: Partial<ShopSettings>) => void;
  onSaveAvatarPresets?: (presets: AvatarPreset[]) => Promise<void>;
  onUpdateAdminPin: (newPin: string) => Promise<void> | void;
  onUpdateGame: (
    gameId: string,
    patch: Partial<
      Pick<
        GameItem,
        | 'title'
        | 'shortTitle'
        | 'subtitle'
        | 'currencyName'
        | 'image'
        | 'iconBadge'
        | 'enabled'
        | 'isPlaceholder'
        | 'sectionHeadings'
        | 'inputMode'
        | 'lookupCode'
        | 'idLabel'
        | 'idPlaceholder'
        | 'hasServerId'
        | 'serverIdLabel'
        | 'serverIdPlaceholder'
      >
    >,
  ) => void;
  onAddGameSlot: (params?: {
    title?: string;
    subtitle?: string;
    currencyName?: string;
    image?: string;
    iconBadge?: string;
    asBlankSlot?: boolean;
    inputMode?: GameInputMode;
    lookupCode?: GameLookupCode;
    idLabel?: string;
    idPlaceholder?: string;
    serverIdLabel?: string;
    serverIdPlaceholder?: string;
  }) => GameItem;
  onUpdatePackage: (
    gameId: string,
    server: ServerRegion,
    pkgId: string,
    patch: Partial<GamePackage>,
  ) => void;
  onAddPackage: (
    gameId: string,
    servers: ServerRegion[],
    pkgData: Omit<GamePackage, 'id'>,
  ) => void;
  onAddBlankPackageSlots: (
    gameId: string,
    server: ServerRegion,
    count: number,
  ) => void;
  onDeletePackage: (
    gameId: string,
    server: ServerRegion,
    pkgId: string,
  ) => void;
  onUpdatePaymentAccount: (
    id: string,
    patch: Partial<PaymentAccount>,
  ) => void;
  onAddPaymentAccount: (
    params: Omit<PaymentAccount, 'id'>,
  ) => PaymentAccount;
  onDeletePaymentAccount: (id: string) => void;
  onRestoreDefaultPaymentAccounts: () => void;
  onAddPromoSlide: (params: Omit<PromoSlide, 'id'>) => PromoSlide;
  onUpdatePromoSlide: (id: string, patch: Partial<PromoSlide>) => void;
  onDeletePromoSlide: (id: string) => void;
  onResetPromoSlides: () => void;
  vipLevels: VipTier[];
  vipClaims: VipClaimRecord[];
  onAddVipLevel: (params: Omit<VipTier, 'id'>) => VipTier;
  onUpdateVipLevel: (id: string, patch: Partial<VipTier>) => void;
  onDeleteVipLevel: (id: string) => void;
  onResetVipLevels: () => void;
  onResetVipClaim: (claimId: string) => Promise<void> | void;
  onResetAllVipClaims: () => Promise<void> | void;
  spinWheelSettings: SpinWheelSettings;
  onUpdateSpinWheelSettings: (patch: Partial<SpinWheelSettings>) => void;
  onResetSpinDailyLimits: () => void;
  bannedUsers?: BannedUserRecord[];
  onBanUser?: (params: {
    userId?: string;
    email?: string;
    phone?: string;
    userName?: string;
    reason?: string;
  }) => Promise<{ ok: boolean; record?: BannedUserRecord; error?: string }>;
  onUnbanUser?: (banId: string) => Promise<{ ok: boolean; error?: string }>;
  userWarnings?: UserWarningRecord[];
  onSendWarning?: (params: {
    userId?: string;
    email?: string;
    phone?: string;
    userName?: string;
    warningLevel: UserWarningLevel;
    reason?: string;
    customMessage?: string;
  }) => Promise<{ ok: boolean; record?: UserWarningRecord; error?: string }>;
  onClearWarning?: (warningId: string) => Promise<{ ok: boolean; error?: string }>;
  onEscalateWarningToBan?: (
    warning: UserWarningRecord,
    customBanReason?: string,
  ) => Promise<{ ok: boolean; record?: BannedUserRecord; error?: string }>;
  customerWallets?: CustomerWalletRecord[];
  onDeductWallet?: (params: {
    userId?: string;
    email?: string;
    phone?: string;
    userName?: string;
    amount: number;
  }) => Promise<{
    ok: boolean;
    previousBalance?: number;
    newBalance?: number;
    actualDeducted?: number;
    customerWallet?: CustomerWalletRecord;
    error?: string;
  }>;
  onAddWallet?: (params: {
    userId?: string;
    email?: string;
    phone?: string;
    userName?: string;
    amount: number;
    note?: string;
    adjustmentId?: string;
  }) => Promise<{
    ok: boolean;
    duplicate?: boolean;
    adjustmentId?: string;
    previousBalance?: number;
    newBalance?: number;
    actualAdded?: number;
    customerWallet?: CustomerWalletRecord;
    recharge?: RechargeRecord;
    error?: string;
  }>;
  currentUser?: UserAccount | null;
  onDeleteUserAccount?: (params: {
    userId?: string;
    email?: string;
    phone?: string;
    confirmText: string;
  }) => Promise<{
    ok: boolean;
    deletedAccount?: {
      userId: string;
      userName?: string | null;
      phone?: string | null;
      email?: string | null;
      walletBalance?: number;
    } | null;
    error?: string;
  }>;
  onCheckTelegramWebhook?: (origin?: string) => Promise<{
    ok: boolean;
    status?: TelegramWebhookStatus;
    error?: string;
  }>;
  onSyncTelegramWebhook?: (origin?: string) => Promise<{
    ok: boolean;
    status?: TelegramWebhookStatus;
    error?: string;
  }>;
  onNotify: (msg: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
  adminReferrals?: ReferralRecord[];
  adminTopReferrers?: TopReferrerSummary[];
  onSaveReferralSettings?: (next: ReferralSettings) => Promise<{ ok: boolean; error?: string }>;
  onListGiftCodes?: () => Promise<{
    ok: boolean;
    giftCodes?: GiftCodeRecord[];
    fallbackStorage?: boolean;
    schemaNeedsMigration?: boolean;
    error?: string;
  }>;
  onCreateGiftCode?: (input: GiftCodeFormInput) => Promise<{
    ok: boolean;
    giftCode?: GiftCodeRecord;
    fallbackStorage?: boolean;
    schemaNeedsMigration?: boolean;
    error?: string;
  }>;
  onUpdateGiftCode?: (
    id: string,
    input: Partial<GiftCodeFormInput>,
  ) => Promise<{ ok: boolean; giftCode?: GiftCodeRecord; fallbackStorage?: boolean; error?: string }>;
  onToggleGiftCode?: (
    id: string,
    isActive: boolean,
  ) => Promise<{ ok: boolean; giftCode?: GiftCodeRecord; fallbackStorage?: boolean; error?: string }>;
  onDeleteGiftCode?: (id: string) => Promise<{ ok: boolean; deletedId?: string; error?: string }>;
  onFetchGiftCodeRedemptions?: (id: string) => Promise<{
    ok: boolean;
    redemptions?: GiftCodeRedemptionRecord[];
    error?: string;
  }>;
  onFetchSpinChancesOverview?: (search?: string) => Promise<{
    ok: boolean;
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
}

type AdminTab =
  | 'recharges'
  | 'orders'
  | 'catalog'
  | 'vip'
  | 'spinwheel'
  | 'payments'
  | 'promos'
  | 'newsbanner'
  | 'seasonal'
  | 'avatars'
  | 'referrals'
  | 'giftcodes'
  | 'gameshub'
  | 'wallets'
  | 'warnings'
  | 'banned'
  | 'shop';

const QUICK_DEDUCT_AMOUNTS = [500, 1000, 2000, 5000] as const;
const QUICK_ADD_AMOUNTS = [1000, 5000, 10000, 20000, 50000, 100000] as const;

const DEFAULT_PROMO_IMAGE = '/src/assets/images/promo_gaming_events_1796725310668.jpg';

const REJECT_QUICK_REASONS_ORDER = [
  'Game ID မှားယွင်းနေပါသည်',
  'Server မမှန်ပါ',
  'ပစ္စည်းပြတ်လပ်နေပါသည်',
  'ပြေစာမမှန်ကန်ပါ',
];

const REJECT_QUICK_REASONS_RECHARGE = [
  'ပြေစာမမှန်ကန်ပါ',
  'ငွေလွှဲပမာဏ မကိုက်ညီပါ',
  'Screenshot မထင်ရှားပါ',
  'ငွေဝင်ရောက်ခြင်း မရှိသေးပါ',
];

const VIP_ICON_OPTIONS = ['⭐', '💎', '👑', '🏆', '🔥', '🛡️'];

function SpinColorPalettePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (hex: string) => void;
}) {
  const safeHex = sanitizeHexColor(value, '#f59e0b');
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10px] font-bold text-[#786446]">
          Color Palette ({SPIN_WHEEL_COLOR_PALETTE.length} Swatches) &amp; Custom Hex
        </span>
        <div className="flex items-center gap-1.5">
          <input
            type="color"
            value={safeHex}
            onChange={(e) => onChange(sanitizeHexColor(e.target.value, safeHex))}
            aria-label="Custom color picker"
            className="w-7 h-7 rounded-lg border border-[#e8cfa0] bg-white p-0.5 cursor-pointer"
          />
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onBlur={() => onChange(sanitizeHexColor(value, safeHex))}
            placeholder="#f59e0b"
            maxLength={7}
            className="w-20 px-2 py-1 rounded-lg bg-white border border-[#e8cfa0] font-mono-num text-[11px] font-bold text-[#292012] outline-none focus:border-[#d97706]"
          />
        </div>
      </div>

      <div className="grid grid-cols-8 sm:grid-cols-12 gap-1.5 p-2 rounded-xl bg-white border border-[#e8cfa0]">
        {SPIN_WHEEL_COLOR_PALETTE.map((swatch) => {
          const isSelected = safeHex === swatch.hex.toLowerCase();
          return (
            <button
              key={swatch.hex}
              type="button"
              title={`${swatch.name} (${swatch.hex})`}
              aria-label={`Select ${swatch.name}`}
              onClick={() => onChange(swatch.hex)}
              className={`w-full aspect-square rounded-lg flex items-center justify-center transition-transform cursor-pointer ${
                isSelected
                  ? 'ring-2 ring-offset-1 ring-[#292012] scale-110 z-10'
                  : 'hover:scale-105 border border-black/10'
              }`}
              style={{ backgroundColor: swatch.hex }}
            >
              {isSelected && (
                <Check className="w-3 h-3 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] stroke-[3]" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function AdminPanelModal({
  isOpen,
  isSyncingCloud = false,
  adminSyncError = null,
  adminServiceRoleConfigured = true,
  recharges,
  orders,
  shopSettings,
  games,
  paymentAccounts,
  promoSlides,
  onClose,
  onRefreshCloud,
  onUnlockAdmin,
  onLockAdmin,
  onVerifyAdminPin,
  onApproveRecharge,
  onRejectRecharge,
  onApproveOrder,
  onProcessOrder,
  onRejectOrder,
  onUpdateShopSettings,
  onSaveAvatarPresets,
  adminReferrals = [],
  adminTopReferrers = [],
  onSaveReferralSettings,
  onListGiftCodes,
  onCreateGiftCode,
  onUpdateGiftCode,
  onToggleGiftCode,
  onDeleteGiftCode,
  onFetchGiftCodeRedemptions,
  onFetchSpinChancesOverview,
  onAdjustSpinChance,
  onResetUserSpinsToday,
  onUpdateAdminPin,
  onUpdateGame,
  onAddGameSlot,
  onUpdatePackage,
  onAddPackage,
  onAddBlankPackageSlots,
  onDeletePackage,
  onUpdatePaymentAccount,
  onAddPaymentAccount,
  onDeletePaymentAccount,
  onRestoreDefaultPaymentAccounts,
  onAddPromoSlide,
  onUpdatePromoSlide,
  onDeletePromoSlide,
  onResetPromoSlides,
  vipLevels,
  vipClaims,
  onAddVipLevel,
  onUpdateVipLevel,
  onDeleteVipLevel,
  onResetVipLevels,
  onResetVipClaim,
  onResetAllVipClaims,
  spinWheelSettings,
  onUpdateSpinWheelSettings,
  onResetSpinDailyLimits,
  bannedUsers = [],
  onBanUser,
  onUnbanUser,
  userWarnings = [],
  onSendWarning,
  onClearWarning,
  onEscalateWarningToBan,
  customerWallets = [],
  onDeductWallet,
  onAddWallet,
  currentUser = null,
  onDeleteUserAccount,
  onCheckTelegramWebhook,
  onSyncTelegramWebhook,
  onNotify,
}: AdminPanelModalProps) {
  const [pinInput, setPinInput] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [isCheckingPin, setIsCheckingPin] = useState(false);
  const [isUpdatingPin, setIsUpdatingPin] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('recharges');
  const [errorLogOpen, setErrorLogOpen] = useState(false);
  const [copiedSyncError, setCopiedSyncError] = useState(false);
  const capturedErrors = useCapturedErrors();
  const activeCapturedErrorCount = capturedErrors.filter((e) => !e.dismissed).length;
  const [previewSlipUrl, setPreviewSlipUrl] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<
    | { type: 'order'; item: OrderRecord }
    | { type: 'recharge'; item: RechargeRecord }
    | null
  >(null);
  const [rejectReasonInput, setRejectReasonInput] = useState('');

  // Change Admin PIN / Password State
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [showPinFields, setShowPinFields] = useState(false);
  const [pinFormError, setPinFormError] = useState('');
  const [pinFormSuccess, setPinFormSuccess] = useState('');
  const pinSectionRef = useRef<HTMLFormElement | null>(null);

  const safeRecharges = useMemo(
    () => (Array.isArray(recharges) ? recharges : []),
    [recharges],
  );
  const safeOrders = useMemo(
    () => (Array.isArray(orders) ? orders : []),
    [orders],
  );
  const safeGames = useMemo(
    () => (Array.isArray(games) ? games : []),
    [games],
  );
  const safePaymentAccounts = useMemo(
    () => (Array.isArray(paymentAccounts) ? paymentAccounts : []),
    [paymentAccounts],
  );
  const safePromoSlides = useMemo(
    () => (Array.isArray(promoSlides) ? promoSlides : []),
    [promoSlides],
  );
  const safeVipLevels = useMemo(
    () => (Array.isArray(vipLevels) ? vipLevels : []),
    [vipLevels],
  );
  const safeVipClaims = useMemo(
    () => (Array.isArray(vipClaims) ? vipClaims : []),
    [vipClaims],
  );
  const safeBannedUsers = useMemo(
    () =>
      Array.isArray(bannedUsers)
        ? bannedUsers.filter((item) => Boolean(item) && item.isActive)
        : [],
    [bannedUsers],
  );

  // Banned Accounts Editor & Quick-Ban Modal State
  const [banEmailInput, setBanEmailInput] = useState('');
  const [banPhoneInput, setBanPhoneInput] = useState('');
  const [banUserIdInput, setBanUserIdInput] = useState('');
  const [banUserNameInput, setBanUserNameInput] = useState('');
  const [banReasonInput, setBanReasonInput] = useState(DEFAULT_BAN_REASON);
  const [isSubmittingBan, setIsSubmittingBan] = useState(false);
  const [unbanningId, setUnbanningId] = useState<string | null>(null);
  const [banModalTarget, setBanModalTarget] = useState<{
    userId?: string;
    email?: string;
    phone?: string;
    userName?: string;
    sourceLabel: string;
  } | null>(null);
  const [banModalReasonInput, setBanModalReasonInput] = useState(DEFAULT_BAN_REASON);

  // Customer Warnings Editor & Quick-Warn Modal State
  const safeUserWarnings = useMemo(
    () =>
      Array.isArray(userWarnings)
        ? userWarnings.filter((item) => Boolean(item) && item.isActive)
        : [],
    [userWarnings],
  );
  const [warnEmailInput, setWarnEmailInput] = useState('');
  const [warnPhoneInput, setWarnPhoneInput] = useState('');
  const [warnUserIdInput, setWarnUserIdInput] = useState('');
  const [warnUserNameInput, setWarnUserNameInput] = useState('');
  const [warnLevelInput, setWarnLevelInput] = useState<UserWarningLevel>(1);
  const [warnReasonInput, setWarnReasonInput] = useState<string>(DEFAULT_WARNING_REASON);
  const [warnCustomMessageInput, setWarnCustomMessageInput] = useState('');
  const [isSubmittingWarning, setIsSubmittingWarning] = useState(false);
  const [clearingWarningId, setClearingWarningId] = useState<string | null>(null);
  const [escalatingWarningId, setEscalatingWarningId] = useState<string | null>(null);
  const [warnModalTarget, setWarnModalTarget] = useState<{
    userId?: string;
    email?: string;
    phone?: string;
    userName?: string;
    sourceLabel: string;
  } | null>(null);
  const [warnModalLevelInput, setWarnModalLevelInput] = useState<UserWarningLevel>(1);
  const [warnModalReasonInput, setWarnModalReasonInput] = useState<string>(DEFAULT_WARNING_REASON);
  const [warnModalCustomMessageInput, setWarnModalCustomMessageInput] = useState('');

  // Silent Customer Wallet Deduction & Telegram Webhook Diagnostics State
  const safeCustomerWallets = useMemo(
    () =>
      (Array.isArray(customerWallets) ? customerWallets.filter((w) => Boolean(w?.userId)) : [])
        .slice()
        .sort((a, b) => (b.walletBalance || 0) - (a.walletBalance || 0)),
    [customerWallets],
  );
  const [walletActionMode, setWalletActionMode] = useState<'add' | 'deduct'>('add');
  const [deductEmailInput, setDeductEmailInput] = useState('');
  const [deductPhoneInput, setDeductPhoneInput] = useState('');
  const [deductUserIdInput, setDeductUserIdInput] = useState('');
  const [deductUserNameInput, setDeductUserNameInput] = useState('');
  const [deductAmountInput, setDeductAmountInput] = useState('500');
  const [addWalletAmountInput, setAddWalletAmountInput] = useState('5000');
  const [addWalletNoteInput, setAddWalletNoteInput] = useState('');
  const [isSubmittingDeduct, setIsSubmittingDeduct] = useState(false);
  const [isSubmittingAddWallet, setIsSubmittingAddWallet] = useState(false);
  const addWalletLockRef = useRef(false);
  const [walletSearchInput, setWalletSearchInput] = useState('');
  const [deductModalTarget, setDeductModalTarget] = useState<{
    userId?: string;
    email?: string;
    phone?: string;
    userName?: string;
    currentBalance?: number;
    sourceLabel: string;
  } | null>(null);
  const [deductModalAmountInput, setDeductModalAmountInput] = useState('500');
  const [addModalTarget, setAddModalTarget] = useState<{
    userId?: string;
    email?: string;
    phone?: string;
    userName?: string;
    currentBalance?: number;
    sourceLabel: string;
  } | null>(null);
  const [addModalAmountInput, setAddModalAmountInput] = useState('5000');
  const [addModalNoteInput, setAddModalNoteInput] = useState('');
  const [deleteAccountModalTarget, setDeleteAccountModalTarget] = useState<{
    userId?: string;
    email?: string;
    phone?: string;
    userName?: string;
    currentBalance?: number;
    sourceLabel: string;
    isProtectedAdmin?: boolean;
  } | null>(null);
  const [deleteAccountConfirmInput, setDeleteAccountConfirmInput] = useState('');
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);
  const [isSubmittingDeleteAccount, setIsSubmittingDeleteAccount] = useState(false);

  const [telegramStatus, setTelegramStatus] = useState<TelegramWebhookStatus | null>(null);
  const [telegramStatusError, setTelegramStatusError] = useState<string | null>(null);
  const [isCheckingTelegram, setIsCheckingTelegram] = useState(false);
  const [isSyncingTelegram, setIsSyncingTelegram] = useState(false);

  // Shop Info Form State
  const [shopNameInput, setShopNameInput] = useState(shopSettings?.shopName || '');
  const [shopTaglineInput, setShopTaglineInput] = useState(shopSettings?.shopTagline || '');
  const [shopBioInput, setShopBioInput] = useState(shopSettings?.shopBio || '');
  const [shopLogoInput, setShopLogoInput] = useState(shopSettings?.shopLogo || '');
  const [shopBgColorInput, setShopBgColorInput] = useState(
    normalizeStoreThemeHex(shopSettings?.bgColor),
  );

  // Customer Support & Contact Editor State
  const initialSupport = resolveSupportContact(shopSettings);
  const [supportPhoneInput, setSupportPhoneInput] = useState(initialSupport.phone);
  const [supportPhoneEnabled, setSupportPhoneEnabled] = useState(
    initialSupport.phoneEnabled !== false,
  );
  const [supportViberInput, setSupportViberInput] = useState(initialSupport.viber);
  const [supportViberEnabled, setSupportViberEnabled] = useState(
    initialSupport.viberEnabled !== false,
  );
  const [supportFbLabelInput, setSupportFbLabelInput] = useState(
    initialSupport.facebookLabel,
  );
  const [supportFbUrlInput, setSupportFbUrlInput] = useState(
    initialSupport.facebookUrl,
  );
  const [supportFbEnabled, setSupportFbEnabled] = useState(
    initialSupport.facebookEnabled !== false,
  );
  const [supportHoursInput, setSupportHoursInput] = useState(
    initialSupport.hours || SHOP_CONTACT.hours,
  );
  const [extraChannels, setExtraChannels] = useState<CustomSupportChannel[]>(
    Array.isArray(initialSupport.extraChannels) ? initialSupport.extraChannels : [],
  );
  const [newChannelLabel, setNewChannelLabel] = useState('');
  const [newChannelValue, setNewChannelValue] = useState('');
  const [newChannelUrl, setNewChannelUrl] = useState('');

  // Catalog Editor State
  const editableGames = useMemo(
    () => safeGames.filter((g) => Boolean(g) && !g.isNewsCard),
    [safeGames],
  );
  const [selectedGameId, setSelectedGameId] = useState<string>(
    editableGames[0]?.id || '',
  );
  const [selectedServer, setSelectedServer] = useState<ServerRegion>('Global');

  const selectedGame = useMemo(
    () =>
      editableGames.find((g) => g.id === selectedGameId) || editableGames[0],
    [editableGames, selectedGameId],
  );

  // Game Editor Draft
  const [editingGameOpen, setEditingGameOpen] = useState(false);
  const [gameTitleInput, setGameTitleInput] = useState('');
  const [gameSubtitleInput, setGameSubtitleInput] = useState('');
  const [gameCurrencyInput, setGameCurrencyInput] = useState('');
  const [gameImageInput, setGameImageInput] = useState('');
  const [gameIconBadgeInput, setGameIconBadgeInput] = useState('');
  const [gameEnabledInput, setGameEnabledInput] = useState(true);
  const [gameInputMode, setGameInputMode] = useState<GameInputMode>('id_server');
  const [gameLookupCode, setGameLookupCode] = useState<GameLookupCode>('none');
  const [gameIdLabelInput, setGameIdLabelInput] = useState('Player ID');
  const [gameIdPlaceholderInput, setGameIdPlaceholderInput] = useState('Enter Player ID');
  const [gameServerIdLabelInput, setGameServerIdLabelInput] = useState('Zone/Server ID');
  const [gameServerIdPlaceholderInput, setGameServerIdPlaceholderInput] = useState('Zone/Server ID');

  // Custom Section Headings Draft
  const [customHeadingInput, setCustomHeadingInput] = useState('');

  // New Item Form State
  const [addItemOpen, setAddItemOpen] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemPrice, setNewItemPrice] = useState('');
  const [newItemSectionHeading, setNewItemSectionHeading] = useState('Packs');
  const [newItemSubLabel, setNewItemSubLabel] = useState('Instant Delivery');
  const [newItemBadge, setNewItemBadge] = useState('');
  const [newItemNote, setNewItemNote] = useState('');
  const [newItemImage, setNewItemImage] = useState('');
  const [newItemIconBadge, setNewItemIconBadge] = useState('💎');
  const [newItemApplyBothServers, setNewItemApplyBothServers] = useState(false);
  const [newItemEnabled, setNewItemEnabled] = useState(true);
  const [newItemInputMode, setNewItemInputMode] = useState<GameInputMode | 'inherit'>('inherit');
  const [newItemIdLabel, setNewItemIdLabel] = useState('');
  const [newItemServerIdLabel, setNewItemServerIdLabel] = useState('');

  // Package Inline Editor State
  const [editingPkgId, setEditingPkgId] = useState<string | null>(null);
  const [pkgNameInput, setPkgNameInput] = useState('');
  const [pkgPriceInput, setPkgPriceInput] = useState('');
  const [pkgSectionHeadingInput, setPkgSectionHeadingInput] = useState('Packs');
  const [pkgSubLabelInput, setPkgSubLabelInput] = useState('');
  const [pkgBadgeInput, setPkgBadgeInput] = useState('');
  const [pkgNoteInput, setPkgNoteInput] = useState('');
  const [pkgImageInput, setPkgImageInput] = useState('');
  const [pkgIconBadgeInput, setPkgIconBadgeInput] = useState('');
  const [pkgEnabledInput, setPkgEnabledInput] = useState(true);
  const [pkgInputMode, setPkgInputMode] = useState<GameInputMode | 'inherit'>('inherit');
  const [pkgIdLabelInput, setPkgIdLabelInput] = useState('');
  const [pkgServerIdLabelInput, setPkgServerIdLabelInput] = useState('');

  // Payment Channels Editor State
  const [addPayOpen, setAddPayOpen] = useState(false);
  const [newPayProvider, setNewPayProvider] = useState('');
  const [newPayShortCode, setNewPayShortCode] = useState('');
  const [newPayNumber, setNewPayNumber] = useState('');
  const [newPayHolder, setNewPayHolder] = useState('');
  const [newPayThemeId, setNewPayThemeId] = useState('emerald');
  const [newPayGuide, setNewPayGuide] = useState('');
  const [newPayLogoUrl, setNewPayLogoUrl] = useState('');
  const [isUploadingNewPayLogo, setIsUploadingNewPayLogo] = useState(false);
  const [newPayEnabled, setNewPayEnabled] = useState(true);

  const [editingPayId, setEditingPayId] = useState<string | null>(null);
  const [confirmDeletePayId, setConfirmDeletePayId] = useState<string | null>(null);
  const [editPayProvider, setEditPayProvider] = useState('');
  const [editPayShortCode, setEditPayShortCode] = useState('');
  const [editPayNumber, setEditPayNumber] = useState('');
  const [editPayHolder, setEditPayHolder] = useState('');
  const [editPayThemeId, setEditPayThemeId] = useState('blue');
  const [editPayGuide, setEditPayGuide] = useState('');
  const [editPayLogoUrl, setEditPayLogoUrl] = useState('');
  const [isUploadingEditPayLogo, setIsUploadingEditPayLogo] = useState(false);
  const [editPayEnabled, setEditPayEnabled] = useState(true);
  const [failedAdminPayLogoIds, setFailedAdminPayLogoIds] = useState<
    Record<string, boolean>
  >({});

  // Promo Slides Editor State
  const [addPromoOpen, setAddPromoOpen] = useState(false);
  const [newPromoKicker, setNewPromoKicker] = useState('');
  const [newPromoTitle, setNewPromoTitle] = useState('');
  const [newPromoSubtitle, setNewPromoSubtitle] = useState('');
  const [newPromoActionType, setNewPromoActionType] = useState<'game' | 'recharge' | 'news'>('game');
  const [newPromoTargetGameId, setNewPromoTargetGameId] = useState(
    editableGames[0]?.id || '',
  );
  const [newPromoCtaLabel, setNewPromoCtaLabel] = useState('Top-Up Now');
  const [newPromoImage, setNewPromoImage] = useState(DEFAULT_PROMO_IMAGE);

  const [editingPromoId, setEditingPromoId] = useState<string | null>(null);
  const [editPromoKicker, setEditPromoKicker] = useState('');
  const [editPromoTitle, setEditPromoTitle] = useState('');
  const [editPromoSubtitle, setEditPromoSubtitle] = useState('');
  const [editPromoActionType, setEditPromoActionType] = useState<'game' | 'recharge' | 'news'>('game');
  const [editPromoTargetGameId, setEditPromoTargetGameId] = useState('');
  const [editPromoCtaLabel, setEditPromoCtaLabel] = useState('');
  const [editPromoImage, setEditPromoImage] = useState('');

  // Main Promotional Banner Carousel Editor State
  const initialMainBanner = resolveMainBannerSettings(shopSettings?.mainBanner);
  const [bannerEnabledInput, setBannerEnabledInput] = useState(initialMainBanner.enabled);
  const [bannerSlideIntervalInput, setBannerSlideIntervalInput] = useState(
    clampBannerIntervalSeconds(initialMainBanner.slideIntervalSeconds),
  );
  const [bannerCards, setBannerCards] = useState<MainBannerCard[]>(
    initialMainBanner.cards || [],
  );
  const [addBannerCardOpen, setAddBannerCardOpen] = useState(false);
  const [newBannerBadgeInput, setNewBannerBadgeInput] = useState('');
  const [newBannerTitleInput, setNewBannerTitleInput] = useState('');
  const [newBannerAnnouncementInput, setNewBannerAnnouncementInput] = useState('');
  const [newBannerImageInput, setNewBannerImageInput] = useState('');
  const [newBannerSeasonalTheme, setNewBannerSeasonalTheme] =
    useState<BannerSeasonSetting>('auto');
  const [newBannerEnabledInput, setNewBannerEnabledInput] = useState(true);
  const [isUploadingNewBannerImg, setIsUploadingNewBannerImg] = useState(false);

  const [editingBannerCardId, setEditingBannerCardId] = useState<string | null>(null);
  const [confirmDeleteBannerCardId, setConfirmDeleteBannerCardId] = useState<string | null>(null);
  const [editBannerBadgeInput, setEditBannerBadgeInput] = useState('');
  const [editBannerTitleInput, setEditBannerTitleInput] = useState('');
  const [editBannerAnnouncementInput, setEditBannerAnnouncementInput] = useState('');
  const [editBannerImageInput, setEditBannerImageInput] = useState('');
  const [editBannerSeasonalTheme, setEditBannerSeasonalTheme] =
    useState<BannerSeasonSetting>('auto');
  const [editBannerEnabledInput, setEditBannerEnabledInput] = useState(true);
  const [isUploadingEditBannerImg, setIsUploadingEditBannerImg] = useState(false);

  // Game News & Events Editor State
  const safeNewsEvents = useMemo(
    () => resolveNewsEvents(shopSettings?.newsEvents),
    [shopSettings?.newsEvents],
  );
  const [addNewsOpen, setAddNewsOpen] = useState(false);
  const [newNewsGameName, setNewNewsGameName] = useState('');
  const [newNewsDateRange, setNewNewsDateRange] = useState('');
  const [newNewsHighlight, setNewNewsHighlight] = useState('Instant Delivery');
  const [newNewsTitle, setNewNewsTitle] = useState('');
  const [newNewsSummary, setNewNewsSummary] = useState('');
  const [newNewsTargetGameId, setNewNewsTargetGameId] = useState('');
  const [newNewsCtaLabel, setNewNewsCtaLabel] = useState('');

  const [editingNewsId, setEditingNewsId] = useState<string | null>(null);
  const [confirmDeleteNewsId, setConfirmDeleteNewsId] = useState<string | null>(null);
  const [editNewsGameName, setEditNewsGameName] = useState('');
  const [editNewsDateRange, setEditNewsDateRange] = useState('');
  const [editNewsHighlight, setEditNewsHighlight] = useState('');
  const [editNewsTitle, setEditNewsTitle] = useState('');
  const [editNewsSummary, setEditNewsSummary] = useState('');
  const [editNewsTargetGameId, setEditNewsTargetGameId] = useState('');
  const [editNewsCtaLabel, setEditNewsCtaLabel] = useState('');

  // VIP Levels Editor State
  const [addVipOpen, setAddVipOpen] = useState(false);
  const [newVipName, setNewVipName] = useState('');
  const [newVipRequiredMmk, setNewVipRequiredMmk] = useState('');
  const [newVipDiscountPercent, setNewVipDiscountPercent] = useState('');
  const [newVipBonusMmk, setNewVipBonusMmk] = useState('');
  const [newVipColor, setNewVipColor] = useState<VipBadgeColor>('amber');
  const [newVipIcon, setNewVipIcon] = useState('⭐');
  const [newVipEnabled, setNewVipEnabled] = useState(true);

  const [editingVipId, setEditingVipId] = useState<string | null>(null);
  const [confirmDeleteVipId, setConfirmDeleteVipId] = useState<string | null>(null);
  const [confirmResetClaimId, setConfirmResetClaimId] = useState<string | null>(null);
  const [confirmResetAllClaims, setConfirmResetAllClaims] = useState(false);
  const [vipClaimSearchInput, setVipClaimSearchInput] = useState('');
  const [editVipName, setEditVipName] = useState('');
  const [editVipRequiredMmk, setEditVipRequiredMmk] = useState('');
  const [editVipDiscountPercent, setEditVipDiscountPercent] = useState('');
  const [editVipBonusMmk, setEditVipBonusMmk] = useState('');
  const [editVipColor, setEditVipColor] = useState<VipBadgeColor>('amber');
  const [editVipIcon, setEditVipIcon] = useState('⭐');
  const [editVipEnabled, setEditVipEnabled] = useState(true);

  // Spin Wheel Editor State
  const safeSpinSettings = useMemo(
    () => spinWheelSettings || DEFAULT_SPIN_WHEEL_SETTINGS,
    [spinWheelSettings],
  );
  const safeSpinSegments = useMemo(
    () =>
      Array.isArray(safeSpinSettings.segments)
        ? safeSpinSettings.segments
        : DEFAULT_SPIN_WHEEL_SETTINGS.segments,
    [safeSpinSettings.segments],
  );
  const activeSpinSegments = useMemo(
    () => getActiveSpinSegments(safeSpinSettings),
    [safeSpinSettings],
  );
  const totalSpinWeight = useMemo(
    () =>
      activeSpinSegments.reduce(
        (sum, s) => sum + Math.max(0, Number(s?.weight) || 0),
        0,
      ),
    [activeSpinSegments],
  );

  const [spinTitleInput, setSpinTitleInput] = useState(safeSpinSettings.title);
  const [spinSubtitleInput, setSpinSubtitleInput] = useState(safeSpinSettings.subtitle);
  const [spinDailyLimitInput, setSpinDailyLimitInput] = useState(
    String(safeSpinSettings.dailyLimitPerUser ?? 0),
  );
  const [spinMaxPerDayInput, setSpinMaxPerDayInput] = useState(
    String(safeSpinSettings.maxSpinsPerDay ?? 5),
  );

  const safeSpinDepositRules = useMemo(
    () => sanitizeSpinDepositRules(safeSpinSettings.depositRules),
    [safeSpinSettings.depositRules],
  );
  const spinDepositRulesEnabled = safeSpinSettings.depositRulesEnabled !== false;

  const [addSpinRuleOpen, setAddSpinRuleOpen] = useState(false);
  const [newRuleMinDepositInput, setNewRuleMinDepositInput] = useState('');
  const [newRuleSpinsInput, setNewRuleSpinsInput] = useState('1');
  const [newRuleEnabled, setNewRuleEnabled] = useState(true);

  const [editingSpinRuleId, setEditingSpinRuleId] = useState<string | null>(null);
  const [editRuleMinDepositInput, setEditRuleMinDepositInput] = useState('');
  const [editRuleSpinsInput, setEditRuleSpinsInput] = useState('1');
  const [editRuleEnabled, setEditRuleEnabled] = useState(true);

  const [addSpinSegOpen, setAddSpinSegOpen] = useState(false);
  const [newSpinLabel, setNewSpinLabel] = useState('');
  const [newSpinBonusMmk, setNewSpinBonusMmk] = useState('');
  const [newSpinWeight, setNewSpinWeight] = useState('0');
  const [newSpinColor, setNewSpinColor] = useState('#f59e0b');
  const [newSpinEnabled, setNewSpinEnabled] = useState(true);

  const [editingSpinSegId, setEditingSpinSegId] = useState<string | null>(null);
  const [confirmDeleteSpinSegId, setConfirmDeleteSpinSegId] = useState<string | null>(null);
  const [editSpinLabel, setEditSpinLabel] = useState('');
  const [editSpinBonusMmk, setEditSpinBonusMmk] = useState('');
  const [editSpinWeight, setEditSpinWeight] = useState('0');
  const [editSpinColor, setEditSpinColor] = useState('#f59e0b');
  const [editSpinEnabled, setEditSpinEnabled] = useState(true);

  useEffect(() => {
    setSpinTitleInput(safeSpinSettings.title);
    setSpinSubtitleInput(safeSpinSettings.subtitle);
    setSpinDailyLimitInput(String(safeSpinSettings.dailyLimitPerUser ?? 0));
    setSpinMaxPerDayInput(String(safeSpinSettings.maxSpinsPerDay ?? 5));
  }, [
    safeSpinSettings.title,
    safeSpinSettings.subtitle,
    safeSpinSettings.dailyLimitPerUser,
    safeSpinSettings.maxSpinsPerDay,
  ]);

  useEffect(() => {
    setShopNameInput(shopSettings?.shopName || '');
    setShopTaglineInput(shopSettings?.shopTagline || '');
    setShopBioInput(shopSettings?.shopBio || '');
    setShopLogoInput(shopSettings?.shopLogo || '');
    setShopBgColorInput(normalizeStoreThemeHex(shopSettings?.bgColor));
    const resolved = resolveSupportContact(shopSettings);
    setSupportPhoneInput(resolved.phone);
    setSupportPhoneEnabled(resolved.phoneEnabled !== false);
    setSupportViberInput(resolved.viber);
    setSupportViberEnabled(resolved.viberEnabled !== false);
    setSupportFbLabelInput(resolved.facebookLabel);
    setSupportFbUrlInput(resolved.facebookUrl);
    setSupportFbEnabled(resolved.facebookEnabled !== false);
    setSupportHoursInput(resolved.hours || SHOP_CONTACT.hours);
    setExtraChannels(Array.isArray(resolved.extraChannels) ? resolved.extraChannels : []);
    const resolvedBanner = resolveMainBannerSettings(shopSettings?.mainBanner);
    setBannerEnabledInput(resolvedBanner.enabled);
    setBannerSlideIntervalInput(
      clampBannerIntervalSeconds(resolvedBanner.slideIntervalSeconds),
    );
    setBannerCards(resolvedBanner.cards || []);
  }, [shopSettings]);

  useEffect(() => {
    if (selectedGame) {
      const cfg = resolveGameInputConfig(selectedGame);
      setGameTitleInput(selectedGame.title || '');
      setGameSubtitleInput(selectedGame.subtitle || '');
      setGameCurrencyInput(selectedGame.currencyName || '');
      setGameImageInput(selectedGame.image || '');
      setGameIconBadgeInput(selectedGame.iconBadge || '');
      setGameEnabledInput(selectedGame.enabled !== false);
      setGameInputMode(cfg.inputMode);
      setGameLookupCode(cfg.lookupCode);
      setGameIdLabelInput(cfg.primaryLabel);
      setGameIdPlaceholderInput(cfg.primaryPlaceholder);
      setGameServerIdLabelInput(cfg.serverLabel);
      setGameServerIdPlaceholderInput(cfg.serverPlaceholder);
    }
  }, [selectedGame]);

  useEffect(() => {
    if (
      !isOpen ||
      !unlocked ||
      activeTab !== 'shop' ||
      !isSupabaseConfigured ||
      !onCheckTelegramWebhook ||
      telegramStatus ||
      isCheckingTelegram
    ) {
      return;
    }
    let cancelled = false;
    setIsCheckingTelegram(true);
    setTelegramStatusError(null);
    void onCheckTelegramWebhook(
      typeof window !== 'undefined' ? window.location.origin : undefined,
    )
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.status) {
          setTelegramStatus(res.status);
        } else if (res.error) {
          setTelegramStatusError(res.error);
        }
      })
      .finally(() => {
        if (!cancelled) setIsCheckingTelegram(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeTab,
    isCheckingTelegram,
    isOpen,
    onCheckTelegramWebhook,
    telegramStatus,
    unlocked,
  ]);

  const pendingRechargesCount = useMemo(
    () => safeRecharges.filter((r) => r?.status === 'စစ်ဆေးဆဲ').length,
    [safeRecharges],
  );
  const pendingOrdersCount = useMemo(
    () =>
      safeOrders.filter(
        (o) => o?.status === 'စစ်ဆေးဆဲ' || o?.status === 'လုပ်ဆောင်နေပါသည်',
      ).length,
    [safeOrders],
  );
  const sortedVipLevels = useMemo(
    () =>
      [...safeVipLevels].sort(
        (a, b) =>
          (Number(a?.requiredAmountMmk) || 0) -
          (Number(b?.requiredAmountMmk) || 0),
      ),
    [safeVipLevels],
  );
  const enrichedVipClaims = useMemo(() => {
    const byUid = new Map<string, CustomerWalletRecord>();
    const byPhone = new Map<string, CustomerWalletRecord>();
    const byEmail = new Map<string, CustomerWalletRecord>();
    safeCustomerWallets.forEach((w) => {
      if (w.userId) byUid.set(w.userId, w);
      const np = w.userPhone ? normalizePhone(w.userPhone) : '';
      if (np) byPhone.set(np, w);
      const ne = (w.userEmail || '').trim().toLowerCase();
      if (ne) byEmail.set(ne, w);
    });

    const tierById = new Map<string, VipTier>();
    const tierByName = new Map<string, VipTier>();
    sortedVipLevels.forEach((t) => {
      if (t.id) tierById.set(t.id, t);
      if (t.name) tierByName.set(t.name.trim().toLowerCase(), t);
    });

    return safeVipClaims.map((claim) => {
      const cleanPhone = claim.userPhone ? normalizePhone(claim.userPhone) : '';
      const cleanEmail = (claim.userEmail || '').trim().toLowerCase();
      const matchedWallet =
        (claim.userId ? byUid.get(claim.userId) : undefined) ||
        (cleanPhone ? byPhone.get(cleanPhone) : undefined) ||
        (cleanEmail ? byEmail.get(cleanEmail) : undefined);

      const displayName =
        (claim.userName || '').trim() ||
        (matchedWallet?.userName || '').trim() ||
        'Customer';
      const displayPhone =
        (claim.userPhone || '').trim() ||
        (matchedWallet?.userPhone || '').trim() ||
        '';
      const displayEmail =
        (claim.userEmail || '').trim() ||
        (matchedWallet?.userEmail || '').trim() ||
        '';

      const matchedTier =
        (claim.tierId ? tierById.get(claim.tierId) : undefined) ||
        (claim.tierName ? tierByName.get(claim.tierName.trim().toLowerCase()) : undefined);

      return {
        ...claim,
        displayName,
        displayPhone,
        displayEmail,
        bonusAmountMmk: Math.max(0, Math.round(Number(claim.bonusAmountMmk) || 0)),
        tierIcon: matchedTier?.badgeIcon || '👑',
        tierColor: matchedTier?.badgeColor || ('amber' as VipBadgeColor),
      };
    });
  }, [safeVipClaims, safeCustomerWallets, sortedVipLevels]);

  const totalVipBonusPaidMmk = useMemo(
    () => enrichedVipClaims.reduce((sum, c) => sum + c.bonusAmountMmk, 0),
    [enrichedVipClaims],
  );

  const filteredVipClaims = useMemo(() => {
    const q = vipClaimSearchInput.trim().toLowerCase();
    if (!q) return enrichedVipClaims;
    return enrichedVipClaims.filter((c) => {
      const hay = [
        c.displayName,
        c.displayPhone,
        c.displayEmail,
        c.userId,
        c.tierName,
        c.claimedAt,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [enrichedVipClaims, vipClaimSearchInput]);
  const gameSectionHeadings = useMemo(
    () => collectGameSectionHeadings(selectedGame),
    [selectedGame],
  );
  const quickSectionHeadings = useMemo(() => {
    const merged: string[] = [];
    const seen = new Set<string>();
    [...gameSectionHeadings, ...PRESET_SECTION_HEADINGS].forEach((h) => {
      const clean = h.trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(clean);
      }
    });
    return merged;
  }, [gameSectionHeadings]);

  if (!isOpen) return null;

  const resetPinChangeForm = () => {
    setCurrentPinInput('');
    setNewPinInput('');
    setConfirmPinInput('');
    setShowPinFields(false);
    setPinFormError('');
    setPinFormSuccess('');
  };

  const handleClose = () => {
    setUnlocked(false);
    setPinInput('');
    resetPinChangeForm();
    setRejectTarget(null);
    setRejectReasonInput('');
    setPreviewSlipUrl(null);
    setEditingPkgId(null);
    setAddItemOpen(false);
    setEditingGameOpen(false);
    setEditingPayId(null);
    setConfirmDeletePayId(null);
    setAddPayOpen(false);
    setEditingPromoId(null);
    setAddPromoOpen(false);
    setEditingVipId(null);
    setConfirmDeleteVipId(null);
    setConfirmResetClaimId(null);
    setConfirmResetAllClaims(false);
    setAddVipOpen(false);
    setEditingSpinSegId(null);
    setConfirmDeleteSpinSegId(null);
    setAddSpinSegOpen(false);
    setAddSpinRuleOpen(false);
    setEditingSpinRuleId(null);
    setBanModalTarget(null);
    setBanModalReasonInput(DEFAULT_BAN_REASON);
    setWarnModalTarget(null);
    setWarnModalLevelInput(1);
    setWarnModalReasonInput(DEFAULT_WARNING_REASON);
    setWarnModalCustomMessageInput('');
    setDeductModalTarget(null);
    setDeductModalAmountInput('500');
    setTelegramStatusError(null);
    onClose();
  };

  const findCustomerActiveBan = (target: {
    userId?: string;
    phone?: string;
    email?: string;
  }): BannedUserRecord | undefined =>
    safeBannedUsers.find((b) =>
      matchesBannedRecord(b, {
        userId: target.userId || '',
        phone: target.phone || '',
        email: target.email || '',
      }),
    );

  const findCustomerHighestWarning = (target: {
    userId?: string;
    phone?: string;
    email?: string;
  }): UserWarningRecord | undefined => {
    const matched = safeUserWarnings.filter((w) =>
      matchesWarningRecord(w, {
        userId: target.userId || '',
        phone: target.phone || '',
        email: target.email || '',
      }),
    );
    if (matched.length === 0) return undefined;
    return matched.find((w) => w.warningLevel === 2) || matched[0];
  };

  const handleSubmitBanForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onBanUser || isSubmittingBan) return;
    const email = banEmailInput.trim();
    const phone = banPhoneInput.trim();
    const userId = banUserIdInput.trim();
    const userName = banUserNameInput.trim();
    const reason = banReasonInput.trim() || DEFAULT_BAN_REASON;

    if (!email && !phone && !userId) {
      onNotify(
        'Email, Phone, သို့မဟုတ် User ID အနည်းဆုံး တစ်ခု ထည့်သွင်းပေးပါ။',
        'warn',
      );
      return;
    }

    setIsSubmittingBan(true);
    try {
      const res = await onBanUser({
        email: email || undefined,
        phone: phone || undefined,
        userId: userId || undefined,
        userName: userName || undefined,
        reason,
      });
      if (!res.ok) {
        onNotify(res.error || 'Account ban failed.', 'error');
        return;
      }
      setBanEmailInput('');
      setBanPhoneInput('');
      setBanUserIdInput('');
      setBanUserNameInput('');
      setBanReasonInput(DEFAULT_BAN_REASON);
      onNotify(
        'သက်ဆိုင်ရာ Customer Account ကို Ban လုပ်ပြီးပါပြီ။',
        'success',
      );
    } finally {
      setIsSubmittingBan(false);
    }
  };

  const handleConfirmQuickBan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!banModalTarget || !onBanUser || isSubmittingBan) return;
    setIsSubmittingBan(true);
    try {
      const res = await onBanUser({
        userId: banModalTarget.userId,
        email: banModalTarget.email,
        phone: banModalTarget.phone,
        userName: banModalTarget.userName,
        reason: banModalReasonInput.trim() || DEFAULT_BAN_REASON,
      });
      if (!res.ok) {
        onNotify(res.error || 'Account ban failed.', 'error');
        return;
      }
      setBanModalTarget(null);
      setBanModalReasonInput(DEFAULT_BAN_REASON);
      onNotify(
        `${banModalTarget.sourceLabel} မှ Customer Account ကို Ban လုပ်ပြီးပါပြီ။`,
        'success',
      );
    } finally {
      setIsSubmittingBan(false);
    }
  };

  const handleUnbanAccount = async (ban: BannedUserRecord) => {
    if (!onUnbanUser || unbanningId) return;
    setUnbanningId(ban.id);
    try {
      const res = await onUnbanUser(ban.id);
      if (!res.ok) {
        onNotify(res.error || 'Failed to unban account.', 'error');
        return;
      }
      onNotify('Account ban ကို ပြန်လည်ဖယ်ရှား (Unban) ပြီးပါပြီ။', 'success');
    } finally {
      setUnbanningId(null);
    }
  };

  const handleSubmitWarningForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSendWarning || isSubmittingWarning) return;
    const email = warnEmailInput.trim();
    const phone = warnPhoneInput.trim();
    const userId = warnUserIdInput.trim();
    const userName = warnUserNameInput.trim();
    const reason = warnReasonInput.trim() || DEFAULT_WARNING_REASON;
    const customMessage = warnCustomMessageInput.trim();

    if (!email && !phone && !userId) {
      onNotify(
        'Email, Phone, သို့မဟုတ် User ID အနည်းဆုံး တစ်ခု ထည့်သွင်းပေးပါ။',
        'warn',
      );
      return;
    }

    setIsSubmittingWarning(true);
    try {
      const res = await onSendWarning({
        email: email || undefined,
        phone: phone || undefined,
        userId: userId || undefined,
        userName: userName || undefined,
        warningLevel: warnLevelInput,
        reason,
        customMessage: customMessage || undefined,
      });
      if (!res.ok) {
        onNotify(res.error || 'Failed to send warning.', 'error');
        return;
      }
      setWarnEmailInput('');
      setWarnPhoneInput('');
      setWarnUserIdInput('');
      setWarnUserNameInput('');
      setWarnReasonInput(DEFAULT_WARNING_REASON);
      setWarnCustomMessageInput('');
      onNotify(
        `${getWarningShortBadge(warnLevelInput)} သတိပေးစာကို ပေးပို့ပြီးပါပြီ။`,
        'success',
      );
    } finally {
      setIsSubmittingWarning(false);
    }
  };

  const handleConfirmQuickWarning = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!warnModalTarget || !onSendWarning || isSubmittingWarning) return;
    setIsSubmittingWarning(true);
    try {
      const res = await onSendWarning({
        userId: warnModalTarget.userId,
        email: warnModalTarget.email,
        phone: warnModalTarget.phone,
        userName: warnModalTarget.userName,
        warningLevel: warnModalLevelInput,
        reason: warnModalReasonInput.trim() || DEFAULT_WARNING_REASON,
        customMessage: warnModalCustomMessageInput.trim() || undefined,
      });
      if (!res.ok) {
        onNotify(res.error || 'Failed to send warning.', 'error');
        return;
      }
      const badge = getWarningShortBadge(warnModalLevelInput);
      const src = warnModalTarget.sourceLabel;
      setWarnModalTarget(null);
      setWarnModalLevelInput(1);
      setWarnModalReasonInput(DEFAULT_WARNING_REASON);
      setWarnModalCustomMessageInput('');
      onNotify(`${src} မှ Customer ထံ ${badge} ပေးပို့ပြီးပါပြီ။`, 'success');
    } finally {
      setIsSubmittingWarning(false);
    }
  };

  const handleClearWarning = async (warning: UserWarningRecord) => {
    if (!onClearWarning || clearingWarningId) return;
    setClearingWarningId(warning.id);
    try {
      const res = await onClearWarning(warning.id);
      if (!res.ok) {
        onNotify(res.error || 'Failed to clear warning.', 'error');
        return;
      }
      onNotify('သတိပေးချက်ကို ဖယ်ရှား (Cleared) ပြီးပါပြီ။', 'success');
    } finally {
      setClearingWarningId(null);
    }
  };

  const handleEscalateWarningToBan = async (warning: UserWarningRecord) => {
    if (escalatingWarningId) return;
    if (onEscalateWarningToBan) {
      setEscalatingWarningId(warning.id);
      try {
        const res = await onEscalateWarningToBan(warning);
        if (!res.ok) {
          onNotify(res.error || 'Failed to escalate warning to ban.', 'error');
          return;
        }
        onNotify(
          'သတိပေးခံထားရသော Customer ကို Ban List ထဲသို့ ထည့်သွင်းပြီးပါပြီ။',
          'success',
        );
      } finally {
        setEscalatingWarningId(null);
      }
      return;
    }
    if (onBanUser) {
      setEscalatingWarningId(warning.id);
      try {
        const res = await onBanUser({
          userId: warning.userId,
          email: warning.email,
          phone: warning.phone,
          userName: warning.userName,
          reason: warning.customMessage || warning.reason || DEFAULT_BAN_REASON,
        });
        if (!res.ok) {
          onNotify(res.error || 'Failed to ban user.', 'error');
          return;
        }
        onNotify(
          'သတိပေးခံထားရသော Customer ကို Ban List ထဲသို့ ထည့်သွင်းပြီးပါပြီ။',
          'success',
        );
      } finally {
        setEscalatingWarningId(null);
      }
    }
  };

  const findCustomerWalletRecord = (target: {
    userId?: string;
    phone?: string;
    email?: string;
  }): CustomerWalletRecord | undefined => {
    const cleanUid = (target.userId || '').trim();
    const cleanPhone = normalizePhone(target.phone || '');
    const cleanEmail = (target.email || '').trim().toLowerCase();
    if (!cleanUid && !cleanPhone && !cleanEmail) return undefined;

    return safeCustomerWallets.find((w) => {
      if (cleanUid && (w.userId === cleanUid || w.userId === `usr_${cleanPhone}` || w.userId === `usr-${cleanPhone}`)) {
        return true;
      }
      if (cleanPhone) {
        const wPhone = normalizePhone(w.userPhone || '');
        if (wPhone && wPhone === cleanPhone) return true;
        if (w.userId === `usr_${cleanPhone}` || w.userId === `usr-${cleanPhone}`) return true;
      }
      if (cleanEmail && w.userEmail && w.userEmail.trim().toLowerCase() === cleanEmail) {
        return true;
      }
      return false;
    });
  };

  const matchedFormWallet = findCustomerWalletRecord({
    userId: deductUserIdInput,
    phone: deductPhoneInput,
    email: deductEmailInput,
  });

  const handleOpenQuickDeductModal = (target: {
    userId?: string;
    email?: string;
    phone?: string;
    userName?: string;
    sourceLabel: string;
  }) => {
    const matched = findCustomerWalletRecord(target);
    setDeductModalAmountInput('500');
    setDeductModalTarget({
      userId: matched?.userId || target.userId,
      email: matched?.userEmail || target.email,
      phone: matched?.userPhone || target.phone,
      userName: matched?.userName || target.userName,
      currentBalance: matched?.walletBalance,
      sourceLabel: target.sourceLabel,
    });
  };

  const handleSubmitDeductForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onDeductWallet || isSubmittingDeduct) return;
    const email = deductEmailInput.trim();
    const phone = deductPhoneInput.trim();
    const userId = deductUserIdInput.trim();
    const userName = deductUserNameInput.trim();
    const parsedAmount = Math.round(Number(deductAmountInput.replace(/,/g, '').trim()));

    if (!email && !phone && !userId) {
      onNotify(
        'Email, Phone, သို့မဟုတ် User ID အနည်းဆုံး တစ်ခု ထည့်သွင်းပေးပါ။',
        'warn',
      );
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      onNotify('နှုတ်ယူမည့် MMK ပမာဏကို 0 ထက်ကြီးသော ဂဏန်းဖြင့် ထည့်သွင်းပါ။', 'warn');
      return;
    }

    setIsSubmittingDeduct(true);
    try {
      const res = await onDeductWallet({
        email: email || undefined,
        phone: phone || undefined,
        userId: userId || undefined,
        userName: userName || undefined,
        amount: parsedAmount,
      });
      if (!res.ok) {
        onNotify(res.error || 'Wallet balance deduction failed.', 'error');
        return;
      }
      const prevBal = typeof res.previousBalance === 'number' ? res.previousBalance : 0;
      const newBal = typeof res.newBalance === 'number' ? res.newBalance : 0;
      const deducted = typeof res.actualDeducted === 'number' ? res.actualDeducted : Math.max(0, prevBal - newBal);
      onNotify(
        `Silent Wallet Deduction: -${formatMmk(deducted)} (${formatMmk(prevBal)} → ${formatMmk(newBal)})`,
        'success',
      );
    } finally {
      setIsSubmittingDeduct(false);
    }
  };

  const handleConfirmQuickDeduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deductModalTarget || !onDeductWallet || isSubmittingDeduct) return;
    const parsedAmount = Math.round(Number(deductModalAmountInput.replace(/,/g, '').trim()));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      onNotify('နှုတ်ယူမည့် MMK ပမာဏကို 0 ထက်ကြီးသော ဂဏန်းဖြင့် ထည့်သွင်းပါ။', 'warn');
      return;
    }

    setIsSubmittingDeduct(true);
    try {
      const res = await onDeductWallet({
        userId: deductModalTarget.userId,
        email: deductModalTarget.email,
        phone: deductModalTarget.phone,
        userName: deductModalTarget.userName,
        amount: parsedAmount,
      });
      if (!res.ok) {
        onNotify(res.error || 'Wallet balance deduction failed.', 'error');
        return;
      }
      const prevBal = typeof res.previousBalance === 'number' ? res.previousBalance : 0;
      const newBal = typeof res.newBalance === 'number' ? res.newBalance : 0;
      const deducted = typeof res.actualDeducted === 'number' ? res.actualDeducted : Math.max(0, prevBal - newBal);
      setDeductModalTarget(null);
      setDeductModalAmountInput('500');
      onNotify(
        `${deductModalTarget.sourceLabel}: -${formatMmk(deducted)} နှုတ်ယူပြီးပါပြီ (${formatMmk(prevBal)} → ${formatMmk(newBal)})`,
        'success',
      );
    } finally {
      setIsSubmittingDeduct(false);
    }
  };

  const handleOpenQuickAddModal = (target: {
    userId?: string;
    email?: string;
    phone?: string;
    userName?: string;
    sourceLabel: string;
  }) => {
    const matched = findCustomerWalletRecord(target);
    setAddModalAmountInput('5000');
    setAddModalNoteInput('');
    setAddModalTarget({
      userId: matched?.userId || target.userId,
      email: matched?.userEmail || target.email,
      phone: matched?.userPhone || target.phone,
      userName: matched?.userName || target.userName,
      currentBalance: matched?.walletBalance,
      sourceLabel: target.sourceLabel,
    });
  };

  const handleSubmitAddWalletForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddWallet || isSubmittingAddWallet || addWalletLockRef.current) return;
    const email = deductEmailInput.trim();
    const phone = deductPhoneInput.trim();
    const userId = deductUserIdInput.trim();
    const userName = deductUserNameInput.trim();
    const note = addWalletNoteInput.trim();
    const parsedAmount = Math.round(Number(addWalletAmountInput.replace(/,/g, '').trim()));

    if (!email && !phone && !userId) {
      onNotify(
        'Phone Number, User ID, သို့မဟုတ် Email အနည်းဆုံး တစ်ခု ထည့်သွင်းပေးပါ။',
        'warn',
      );
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      onNotify('ပေါင်းထည့်မည့် MMK ပမာဏကို 0 ထက်ကြီးသော ဂဏန်းဖြင့် ထည့်သွင်းပါ။', 'warn');
      return;
    }

    const adjustmentId = `adj-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    addWalletLockRef.current = true;
    setIsSubmittingAddWallet(true);
    try {
      const res = await onAddWallet({
        email: email || undefined,
        phone: phone || undefined,
        userId: userId || undefined,
        userName: userName || undefined,
        amount: parsedAmount,
        note: note || undefined,
        adjustmentId,
      });
      if (!res.ok) {
        onNotify(res.error || 'Wallet balance addition failed.', 'error');
        return;
      }
      if (res.duplicate) {
        onNotify(
          `Duplicate blocked: adjustment ID (${res.adjustmentId || adjustmentId}) ကို ထည့်သွင်းပြီးသား ဖြစ်ပါသည်။`,
          'info',
        );
        return;
      }
      const prevBal = typeof res.previousBalance === 'number' ? res.previousBalance : 0;
      const newBal = typeof res.newBalance === 'number' ? res.newBalance : prevBal;
      const added = typeof res.actualAdded === 'number' ? res.actualAdded : parsedAmount;
      setAddWalletNoteInput('');
      onNotify(
        `Admin Added: +${formatMmk(added)} ပေါင်းထည့်ပြီး (${formatMmk(prevBal)} → ${formatMmk(newBal)})`,
        'success',
      );
    } finally {
      addWalletLockRef.current = false;
      setIsSubmittingAddWallet(false);
    }
  };

  const handleConfirmQuickAddModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addModalTarget || !onAddWallet || isSubmittingAddWallet || addWalletLockRef.current) return;
    const parsedAmount = Math.round(Number(addModalAmountInput.replace(/,/g, '').trim()));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      onNotify('ပေါင်းထည့်မည့် MMK ပမာဏကို 0 ထက်ကြီးသော ဂဏန်းဖြင့် ထည့်သွင်းပါ။', 'warn');
      return;
    }

    const adjustmentId = `adj-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    addWalletLockRef.current = true;
    setIsSubmittingAddWallet(true);
    try {
      const res = await onAddWallet({
        userId: addModalTarget.userId,
        email: addModalTarget.email,
        phone: addModalTarget.phone,
        userName: addModalTarget.userName,
        amount: parsedAmount,
        note: addModalNoteInput.trim() || undefined,
        adjustmentId,
      });
      if (!res.ok) {
        onNotify(res.error || 'Wallet balance addition failed.', 'error');
        return;
      }
      if (res.duplicate) {
        setAddModalTarget(null);
        onNotify(
          `Duplicate blocked: adjustment ID (${res.adjustmentId || adjustmentId}) ကို ထည့်သွင်းပြီးသား ဖြစ်ပါသည်။`,
          'info',
        );
        return;
      }
      const prevBal = typeof res.previousBalance === 'number' ? res.previousBalance : 0;
      const newBal = typeof res.newBalance === 'number' ? res.newBalance : prevBal;
      const added = typeof res.actualAdded === 'number' ? res.actualAdded : parsedAmount;
      const label = addModalTarget.sourceLabel;
      setAddModalTarget(null);
      setAddModalAmountInput('5000');
      setAddModalNoteInput('');
      onNotify(
        `${label}: +${formatMmk(added)} (Admin Added) ပေါင်းထည့်ပြီးပါပြီ (${formatMmk(prevBal)} → ${formatMmk(newBal)})`,
        'success',
      );
    } finally {
      addWalletLockRef.current = false;
      setIsSubmittingAddWallet(false);
    }
  };

  const isAccountSelfOrAdmin = (target: {
    userId?: string;
    email?: string;
    phone?: string;
    isProtectedAdmin?: boolean;
  }): { protected: boolean; reason: string | null } => {
    if (target.isProtectedAdmin) {
      return { protected: true, reason: 'Admin account (protected)' };
    }
    if (!currentUser) return { protected: false, reason: null };
    const tId = target.userId?.trim() || '';
    const tEmail = target.email?.trim().toLowerCase() || '';
    const tPhone = normalizePhone(target.phone || '');
    const cEmail = currentUser.email?.trim().toLowerCase() || '';
    const cPhone = normalizePhone(currentUser.phone || '');
    if (
      (tId && tId === currentUser.userId) ||
      (tEmail && cEmail && tEmail === cEmail) ||
      (tPhone && cPhone && tPhone === cPhone)
    ) {
      return { protected: true, reason: 'Current signed-in account' };
    }
    return { protected: false, reason: null };
  };

  const handleCloseDeleteAccountModal = () => {
    if (isSubmittingDeleteAccount) return;
    setDeleteAccountModalTarget(null);
    setDeleteAccountConfirmInput('');
    setDeleteAccountError(null);
  };

  const handleOpenDeleteAccountModal = (target: {
    userId?: string;
    email?: string;
    phone?: string;
    userName?: string;
    sourceLabel: string;
    isProtectedAdmin?: boolean;
  }) => {
    const matched = findCustomerWalletRecord(target);
    const guard = isAccountSelfOrAdmin({
      userId: matched?.userId || target.userId,
      email: matched?.userEmail || target.email,
      phone: matched?.userPhone || target.phone,
      isProtectedAdmin: matched?.isProtectedAdmin || target.isProtectedAdmin,
    });
    if (guard.protected) {
      onNotify(guard.reason || 'This account is protected and cannot be deleted.', 'warn');
      return;
    }
    setDeleteAccountConfirmInput('');
    setDeleteAccountError(null);
    setDeleteAccountModalTarget({
      userId: matched?.userId || target.userId,
      email: matched?.userEmail || target.email,
      phone: matched?.userPhone || target.phone,
      userName: matched?.userName || target.userName,
      currentBalance: matched?.walletBalance,
      sourceLabel: target.sourceLabel,
      isProtectedAdmin: Boolean(matched?.isProtectedAdmin || target.isProtectedAdmin),
    });
  };

  const handleConfirmDeleteAccount = async () => {
    if (!deleteAccountModalTarget || !onDeleteUserAccount || isSubmittingDeleteAccount) return;
    if (deleteAccountConfirmInput.trim() !== 'DELETE') {
      setDeleteAccountError('Please type DELETE exactly to confirm permanent deletion.');
      return;
    }
    setDeleteAccountError(null);
    setIsSubmittingDeleteAccount(true);
    try {
      const res = await onDeleteUserAccount({
        userId: deleteAccountModalTarget.userId,
        email: deleteAccountModalTarget.email,
        phone: deleteAccountModalTarget.phone,
        confirmText: deleteAccountConfirmInput.trim(),
      });
      if (!res.ok) {
        const msg = res.error || 'Account deletion failed. No changes were committed.';
        setDeleteAccountError(msg);
        onNotify(msg, 'error');
        return;
      }
      const targetPhone = normalizePhone(deleteAccountModalTarget.phone || '');
      const targetEmail = (deleteAccountModalTarget.email || '').trim().toLowerCase();
      if (
        (deleteAccountModalTarget.userId &&
          deductUserIdInput.trim() === deleteAccountModalTarget.userId) ||
        (targetPhone && normalizePhone(deductPhoneInput) === targetPhone) ||
        (targetEmail && deductEmailInput.trim().toLowerCase() === targetEmail)
      ) {
        setDeductUserIdInput('');
        setDeductPhoneInput('');
        setDeductEmailInput('');
        setDeductUserNameInput('');
      }
      const label = deleteAccountModalTarget.sourceLabel;
      setDeleteAccountModalTarget(null);
      setDeleteAccountConfirmInput('');
      setDeleteAccountError(null);
      onNotify(
        `Account "${label}" and all associated data have been permanently deleted.`,
        'success',
      );
    } finally {
      setIsSubmittingDeleteAccount(false);
    }
  };

  const handleCheckTelegramStatus = async () => {
    if (!onCheckTelegramWebhook || isCheckingTelegram) return;
    setIsCheckingTelegram(true);
    setTelegramStatusError(null);
    try {
      const res = await onCheckTelegramWebhook(
        typeof window !== 'undefined' ? window.location.origin : undefined,
      );
      if (!res.ok || !res.status) {
        const errMsg = res.error || 'Failed to check Telegram webhook status';
        setTelegramStatusError(errMsg);
        onNotify(errMsg, 'error');
        return;
      }
      setTelegramStatus(res.status);
      onNotify('Telegram webhook status updated.', 'success');
    } finally {
      setIsCheckingTelegram(false);
    }
  };

  const handleSyncTelegramWebhook = async () => {
    if (!onSyncTelegramWebhook || isSyncingTelegram) return;
    setIsSyncingTelegram(true);
    setTelegramStatusError(null);
    try {
      const res = await onSyncTelegramWebhook(
        typeof window !== 'undefined' ? window.location.origin : undefined,
      );
      if (!res.ok || !res.status) {
        const errMsg = res.error || 'Failed to sync Telegram webhook';
        setTelegramStatusError(errMsg);
        onNotify(errMsg, 'error');
        return;
      }
      setTelegramStatus(res.status);
      onNotify('Telegram webhook synced to this site!', 'success');
    } finally {
      setIsSyncingTelegram(false);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    const cleanReason = rejectReasonInput.trim();

    try {
      if (rejectTarget.type === 'order') {
        await onRejectOrder(rejectTarget.item.id, cleanReason || undefined);
        onNotify(
          cleanReason
            ? `Order ${rejectTarget.item.orderNo} ကို "${cleanReason}" ဖြင့် ပယ်ဖျက်ပြီး Wallet ထဲသို့ ငွေပြန်အမ်းပြီးပါပြီ။`
            : `Order ${rejectTarget.item.orderNo} ကို ပယ်ဖျက်ပြီး Wallet ထဲသို့ ငွေပြန်အမ်းပြီးပါပြီ။`,
          'warn',
        );
      } else {
        await onRejectRecharge(rejectTarget.item.id, cleanReason || undefined);
        onNotify(
          cleanReason
            ? `${rejectTarget.item.rechargeNo} ကို "${cleanReason}" ဖြင့် ငြင်းပယ်ပြီးပါပြီ။`
            : `${rejectTarget.item.rechargeNo} ကို ငြင်းပယ်ပြီးပါပြီ။`,
          'warn',
        );
      }

      setRejectTarget(null);
      setRejectReasonInput('');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Reject action failed. Please try again.',
        'error',
      );
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCheckingPin) return;
    setIsCheckingPin(true);
    const candidatePin = pinInput.trim();
    try {
      const ok = await onVerifyAdminPin(candidatePin);
      if (ok) {
        setUnlocked(true);
        setPinInput('');
        resetPinChangeForm();
        if (onUnlockAdmin) {
          void onUnlockAdmin(candidatePin);
        } else {
          void onRefreshCloud?.();
        }
      } else {
        setPinInput('');
        setUnlocked(false);
        onClose();
        onNotify('Invalid code.', 'error');
      }
    } finally {
      setIsCheckingPin(false);
    }
  };

  const handleOpenPinSection = () => {
    setActiveTab('shop');
    setPinFormError('');
    setPinFormSuccess('');
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        pinSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const inputEl = document.getElementById('current-admin-pin') as HTMLInputElement | null;
        inputEl?.focus();
      }, 60);
    });
  };

  const handleChangeAdminPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUpdatingPin) return;
    setPinFormError('');
    setPinFormSuccess('');

    const cleanCurrent = currentPinInput.trim();
    const cleanNew = newPinInput.trim();
    const cleanConfirm = confirmPinInput.trim();

    if (!cleanCurrent) {
      setPinFormError('လက်ရှိ Admin PIN / Password ကို ထည့်သွင်းပေးပါ။');
      return;
    }

    setIsUpdatingPin(true);
    try {
      const currentValid = await onVerifyAdminPin(cleanCurrent);
      if (!currentValid) {
        setPinFormError('လက်ရှိ Admin PIN / Password မှားယွင်းနေပါသည်။ ထပ်မံစစ်ဆေးပါ။');
        return;
      }
      if (cleanNew.length < 4) {
        setPinFormError(
          'Admin PIN / Password အသစ်သည် အနည်းဆုံး စာလုံး ၄ လုံး (4+ characters) ရှိရပါမည်။',
        );
        return;
      }
      if (cleanNew !== cleanConfirm) {
        setPinFormError('PIN / Password အသစ် နှင့် အတည်ပြုချက် မတူညီပါ။');
        return;
      }

      await onUpdateAdminPin(cleanNew);
      if (onUnlockAdmin) {
        await onUnlockAdmin(cleanNew);
      }
      setCurrentPinInput('');
      setNewPinInput('');
      setConfirmPinInput('');
      setShowPinFields(false);
      const successMsg = 'Admin PIN / Password အသစ်ကို ပြောင်းလဲသိမ်းဆည်းပြီးပါပြီ။';
      setPinFormSuccess(successMsg);
      onNotify(successMsg, 'success');
    } finally {
      setIsUpdatingPin(false);
    }
  };

  const handleSaveShopInfo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopNameInput.trim()) {
      onNotify('ဆိုင်နာမည် ထည့်သွင်းပေးပါ။', 'warn');
      return;
    }
    onUpdateShopSettings({
      shopName: shopNameInput.trim(),
      shopTagline: shopTaglineInput.trim() || 'Game Top-Up Store',
      shopBio: shopBioInput.trim() || 'Instant Delivery · 24/7 MMK Top-Up',
      shopLogo: shopLogoInput.trim() || undefined,
      bgColor: normalizeStoreThemeHex(shopBgColorInput),
    });
    onNotify('Shop Logo, Theme, Name နှင့် Bio ကို သိမ်းဆည်းပြီးပါပြီ။', 'success');
  };

  const handleSaveSupportContact = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = supportPhoneInput.trim();
    const cleanViber = supportViberInput.trim();
    const cleanFbLabel = supportFbLabelInput.trim();
    const rawFbUrl = supportFbUrlInput.trim();
    const safeFbUrl = rawFbUrl
      ? sanitizeExternalUrl(rawFbUrl)
      : SHOP_CONTACT.facebookUrl;

    if (supportPhoneEnabled && !cleanPhone) {
      onNotify('Phone Hotline နံပါတ် ထည့်သွင်းပေးပါ။', 'warn');
      return;
    }
    if (supportViberEnabled && !cleanViber) {
      onNotify('Viber Support နံပါတ် သို့မဟုတ် Link ထည့်သွင်းပေးပါ။', 'warn');
      return;
    }
    if (supportFbEnabled && (!cleanFbLabel || !safeFbUrl)) {
      onNotify(
        'Facebook Page နာမည် နှင့် မှန်ကန်သော URL Link (https://...) ထည့်သွင်းပေးပါ။',
        'warn',
      );
      return;
    }

    const normalizedExtraChannels = extraChannels.map((ch) => ({
      ...ch,
      url: resolveChannelHref(ch) || ch.url,
    }));
    setExtraChannels(normalizedExtraChannels);
    onUpdateShopSettings({
      supportContact: {
        phone: cleanPhone || SHOP_CONTACT.phone,
        phoneEnabled: supportPhoneEnabled,
        viber: cleanViber || SHOP_CONTACT.viber,
        viberEnabled: supportViberEnabled,
        facebookLabel: cleanFbLabel || shopSettings?.shopName || SHOP_CONTACT.facebookLabel,
        facebookUrl: safeFbUrl || SHOP_CONTACT.facebookUrl,
        facebookEnabled: supportFbEnabled,
        hours: supportHoursInput.trim() || SHOP_CONTACT.hours,
        extraChannels: normalizedExtraChannels,
      },
    });
    onNotify(
      'Customer Support & Contact အချက်အလက်များကို သိမ်းဆည်းပြီးပါပြီ။',
      'success',
    );
  };

  const handleAddExtraSupportChannel = () => {
    const label = newChannelLabel.trim();
    const value = newChannelValue.trim();
    const rawUrl = newChannelUrl.trim();
    if (!label || !value) {
      onNotify('Channel နာမည် နှင့် ဆက်သွယ်ရန် ID/နံပါတ် ထည့်သွင်းပါ။', 'warn');
      return;
    }
    if (rawUrl && !sanitizeExternalUrl(rawUrl)) {
      onNotify('URL Link ပုံစံ မမှန်ကန်ပါ (https://t.me/... သို့မဟုတ် https://... ဖြင့်ထည့်ပါ)။', 'warn');
      return;
    }

    const resolvedUrl = resolveChannelHref({
      label,
      value,
      url: rawUrl || undefined,
    });

    const nextChannels: CustomSupportChannel[] = [
      ...extraChannels,
      {
        id: `sup-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        label,
        value,
        url: resolvedUrl,
        enabled: true,
      },
    ];
    setExtraChannels(nextChannels);
    setNewChannelLabel('');
    setNewChannelValue('');
    setNewChannelUrl('');
    onUpdateShopSettings({
      supportContact: {
        phone: supportPhoneInput.trim() || SHOP_CONTACT.phone,
        phoneEnabled: supportPhoneEnabled,
        viber: supportViberInput.trim() || SHOP_CONTACT.viber,
        viberEnabled: supportViberEnabled,
        facebookLabel:
          supportFbLabelInput.trim() ||
          shopSettings?.shopName ||
          SHOP_CONTACT.facebookLabel,
        facebookUrl:
          sanitizeExternalUrl(supportFbUrlInput) || SHOP_CONTACT.facebookUrl,
        facebookEnabled: supportFbEnabled,
        hours: supportHoursInput.trim() || SHOP_CONTACT.hours,
        extraChannels: nextChannels,
      },
    });
    onNotify(`${label} Support Channel အသစ်ထည့်သွင်းပြီးပါပြီ။`, 'success');
  };

  const handleResetSupportDefaults = () => {
    const defaults = {
      phone: SHOP_CONTACT.phone,
      phoneEnabled: true,
      viber: SHOP_CONTACT.viber,
      viberEnabled: true,
      facebookLabel: SHOP_CONTACT.facebookLabel,
      facebookUrl: SHOP_CONTACT.facebookUrl,
      facebookEnabled: true,
      hours: SHOP_CONTACT.hours,
      extraChannels: [] as CustomSupportChannel[],
    };
    setSupportPhoneInput(defaults.phone);
    setSupportPhoneEnabled(true);
    setSupportViberInput(defaults.viber);
    setSupportViberEnabled(true);
    setSupportFbLabelInput(defaults.facebookLabel);
    setSupportFbUrlInput(defaults.facebookUrl);
    setSupportFbEnabled(true);
    setSupportHoursInput(defaults.hours);
    setExtraChannels([]);
    onUpdateShopSettings({ supportContact: defaults });
    onNotify('Support Contact များကို မူလအတိုင်း ပြန်လည်သတ်မှတ်ပြီးပါပြီ။', 'info');
  };

  const handleShopLogoUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Image ဖိုင် (PNG/JPG/WebP) သာ ရွေးချယ်ပါ။', 'warn');
      return;
    }
    setIsUploadingLogo(true);
    try {
      const logoDataUrl = await compressLogoToDataUrl(file, 128);
      let finalLogoUrl = logoDataUrl;
      if (isSupabaseConfigured) {
        try {
          const blob = await dataUrlToBlob(logoDataUrl);
          const uploaded = await uploadReceiptToStorage(blob, {
            folder: 'logos',
            fileName: file.name,
          });
          finalLogoUrl = uploaded.publicUrl;
        } catch {
          // Fall back to compressed 128x128 data URL if Storage upload fails
        }
      }
      setShopLogoInput(finalLogoUrl);
      onUpdateShopSettings({ shopLogo: finalLogoUrl });
      onNotify('Shop Logo ကို 128×128px ဖြင့် ပြောင်းလဲသိမ်းဆည်းပြီးပါပြီ။', 'success');
    } catch {
      onNotify('Logo ပုံဖတ်ရှုရာတွင် အမှားဖြစ်ပေါ်ပါသည်။', 'error');
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleChangeGameInputMode = (nextMode: GameInputMode) => {
    const prevDefaults = getDefaultLabelsForInputMode(gameInputMode);
    const nextDefaults = getDefaultLabelsForInputMode(nextMode);
    setGameInputMode(nextMode);

    if (!gameIdLabelInput.trim() || gameIdLabelInput.trim() === prevDefaults.idLabel) {
      setGameIdLabelInput(nextDefaults.idLabel);
    }
    if (
      !gameIdPlaceholderInput.trim() ||
      gameIdPlaceholderInput.trim() === prevDefaults.idPlaceholder
    ) {
      setGameIdPlaceholderInput(nextDefaults.idPlaceholder);
    }
    if (
      !gameServerIdLabelInput.trim() ||
      gameServerIdLabelInput.trim() === prevDefaults.serverIdLabel
    ) {
      setGameServerIdLabelInput(nextDefaults.serverIdLabel);
    }
    if (
      !gameServerIdPlaceholderInput.trim() ||
      gameServerIdPlaceholderInput.trim() === prevDefaults.serverIdPlaceholder
    ) {
      setGameServerIdPlaceholderInput(nextDefaults.serverIdPlaceholder);
    }
  };

  const handleSaveGameDetails = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGame) return;
    const cleanTitle = gameTitleInput.trim();
    if (!cleanTitle) {
      onNotify('ဂိမ်းနာမည် ထည့်သွင်းပေးပါ။', 'warn');
      return;
    }
    const hasServer = gameInputMode === 'id_server' || gameInputMode === 'server_only';
    const modeDefaults = getDefaultLabelsForInputMode(gameInputMode);
    onUpdateGame(selectedGame.id, {
      title: cleanTitle,
      shortTitle: cleanTitle,
      subtitle: gameSubtitleInput.trim() || 'Top-Up',
      currencyName: gameCurrencyInput.trim() || 'Coins',
      image: gameImageInput.trim() || undefined,
      iconBadge: gameIconBadgeInput.trim() || undefined,
      enabled: gameEnabledInput,
      isPlaceholder: false,
      inputMode: gameInputMode,
      lookupCode: gameLookupCode,
      hasServerId: hasServer,
      idLabel: gameIdLabelInput.trim() || modeDefaults.idLabel,
      idPlaceholder: gameIdPlaceholderInput.trim() || modeDefaults.idPlaceholder,
      serverIdLabel: hasServer
        ? gameServerIdLabelInput.trim() || modeDefaults.serverIdLabel
        : undefined,
      serverIdPlaceholder: hasServer
        ? gameServerIdPlaceholderInput.trim() || modeDefaults.serverIdPlaceholder
        : undefined,
    });
    setEditingGameOpen(false);
    onNotify(`${cleanTitle} အချက်အလက်များနှင့် Input Format ကို သိမ်းဆည်းပြီးပါပြီ။`, 'success');
  };

  const handleCreateGameSlot = (asBlankSlot: boolean) => {
    const created = onAddGameSlot({
      title: asBlankSlot ? undefined : 'New Custom Game',
      asBlankSlot,
    });
    setSelectedGameId(created.id);
    setEditingGameOpen(true);
    onNotify(
      asBlankSlot
        ? 'Game နေရာလွတ် (Blank Slot) အသစ်ထည့်ပြီးပါပြီ။'
        : 'Game အသစ်ထည့်သွင်းပြီးပါပြီ။',
      'success',
    );
  };

  const ensureHeadingOnGame = (heading: string) => {
    if (!selectedGame) return;
    const cleanHeading = heading.trim();
    if (!cleanHeading) return;
    const existingAll = collectGameSectionHeadings(selectedGame);
    if (!existingAll.some((h) => h.toLowerCase() === cleanHeading.toLowerCase())) {
      onUpdateGame(selectedGame.id, {
        sectionHeadings: [...existingAll, cleanHeading],
      });
    }
  };

  const handleAddCustomSectionHeading = () => {
    if (!selectedGame) return;
    const clean = customHeadingInput.trim();
    if (!clean) {
      onNotify('ခေါင်းစဉ်အမည် ထည့်သွင်းပေးပါ။', 'warn');
      return;
    }
    const existingAll = collectGameSectionHeadings(selectedGame);
    if (existingAll.some((h) => h.toLowerCase() === clean.toLowerCase())) {
      setNewItemSectionHeading(clean);
      setCustomHeadingInput('');
      onNotify(`"${clean}" ခေါင်းစဉ် ရှိပြီးသားဖြစ်ပါသည်။`, 'info');
      return;
    }
    onUpdateGame(selectedGame.id, {
      sectionHeadings: [...existingAll, clean],
    });
    setNewItemSectionHeading(clean);
    setCustomHeadingInput('');
    onNotify(`"${clean}" Section Heading အသစ် ထည့်သွင်းပြီးပါပြီ။`, 'success');
  };

  const startEditPackage = (pkg: GamePackage) => {
    setEditingPkgId(pkg.id);
    setPkgNameInput(pkg.name);
    setPkgPriceInput(String(pkg.priceMmk));
    setPkgSectionHeadingInput(resolvePackageSectionHeading(pkg));
    setPkgSubLabelInput(pkg.subLabel || '');
    setPkgBadgeInput(pkg.badgeText || (pkg.popular ? 'Hot' : ''));
    setPkgNoteInput(pkg.customNote || '');
    setPkgImageInput(pkg.image || '');
    setPkgIconBadgeInput(pkg.iconBadge || '');
    setPkgEnabledInput(pkg.enabled !== false);
    setPkgInputMode(pkg.inputMode ?? 'inherit');
    setPkgIdLabelInput(pkg.idLabel || '');
    setPkgServerIdLabelInput(pkg.serverIdLabel || '');
  };

  const handleSavePackageEdit = (pkgId: string) => {
    if (!selectedGame) return;
    const price = Number(pkgPriceInput.replace(/[^0-9]/g, ''));
    if (!pkgNameInput.trim()) {
      onNotify('Item နာမည် ထည့်သွင်းပေးပါ။', 'warn');
      return;
    }
    const cleanHeading = pkgSectionHeadingInput.trim() || 'Packs';
    const inferredCategory = inferPackageCategoryFromHeading(cleanHeading);
    ensureHeadingOnGame(cleanHeading);

    const gameInputCfg = resolveGameInputConfig(selectedGame);
    const effectiveMode: GameInputMode =
      pkgInputMode === 'inherit' ? gameInputCfg.inputMode : pkgInputMode;
    const showPrimary =
      effectiveMode === 'id_only' ||
      effectiveMode === 'id_server' ||
      effectiveMode === 'username_only';
    const showServer =
      effectiveMode === 'id_server' || effectiveMode === 'server_only';

    onUpdatePackage(selectedGame.id, selectedServer, pkgId, {
      name: pkgNameInput.trim(),
      priceMmk: Number.isFinite(price) ? price : 0,
      category: inferredCategory,
      sectionHeading: cleanHeading,
      subLabel: pkgSubLabelInput.trim() || undefined,
      badgeText: pkgBadgeInput.trim() || undefined,
      popular: pkgBadgeInput.trim().toLowerCase() === 'hot',
      customNote: pkgNoteInput.trim() || undefined,
      image: pkgImageInput.trim() || undefined,
      iconBadge: pkgIconBadgeInput.trim() || undefined,
      enabled: pkgEnabledInput,
      isPlaceholder: !pkgEnabledInput && price === 0,
      inputMode: pkgInputMode === 'inherit' ? undefined : pkgInputMode,
      idLabel: showPrimary ? pkgIdLabelInput.trim() || undefined : undefined,
      idPlaceholder: undefined,
      serverIdLabel: showServer ? pkgServerIdLabelInput.trim() || undefined : undefined,
      serverIdPlaceholder: undefined,
    });
    setEditingPkgId(null);
    onNotify('Item စျေးနှုန်း၊ ခေါင်းစဉ်နှင့် ပုံကို သိမ်းဆည်းပြီးပါပြီ။', 'success');
  };

  const handleAddNewItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGame) return;
    const price = Number(newItemPrice.replace(/[^0-9]/g, ''));
    if (!newItemName.trim()) {
      onNotify('Item နာမည် ထည့်သွင်းပေးပါ။', 'warn');
      return;
    }
    if (!price || price < 0) {
      onNotify('MMK စျေးနှုန်း မှန်ကန်စွာ ထည့်သွင်းပါ။', 'warn');
      return;
    }

    const cleanHeading = newItemSectionHeading.trim() || 'Packs';
    const inferredCategory = inferPackageCategoryFromHeading(cleanHeading);
    ensureHeadingOnGame(cleanHeading);

    const targets: ServerRegion[] = newItemApplyBothServers
      ? ['Global', 'Myanmar']
      : [selectedServer];

    const gameInputCfg = resolveGameInputConfig(selectedGame);
    const effectiveMode: GameInputMode =
      newItemInputMode === 'inherit' ? gameInputCfg.inputMode : newItemInputMode;
    const showPrimary =
      effectiveMode === 'id_only' ||
      effectiveMode === 'id_server' ||
      effectiveMode === 'username_only';
    const showServer =
      effectiveMode === 'id_server' || effectiveMode === 'server_only';

    onAddPackage(selectedGame.id, targets, {
      name: newItemName.trim(),
      priceMmk: price,
      category: inferredCategory,
      sectionHeading: cleanHeading,
      subLabel: newItemSubLabel.trim() || 'Instant Delivery',
      instantDelivery: true,
      popular: newItemBadge.trim().toLowerCase() === 'hot',
      badgeText: newItemBadge.trim() || undefined,
      customNote: newItemNote.trim() || undefined,
      image: newItemImage.trim() || undefined,
      iconBadge: newItemIconBadge.trim() || undefined,
      enabled: newItemEnabled,
      isPlaceholder: false,
      inputMode: newItemInputMode === 'inherit' ? undefined : newItemInputMode,
      idLabel: showPrimary ? newItemIdLabel.trim() || undefined : undefined,
      serverIdLabel: showServer ? newItemServerIdLabel.trim() || undefined : undefined,
    });

    setNewItemName('');
    setNewItemPrice('');
    setNewItemBadge('');
    setNewItemNote('');
    setNewItemImage('');
    setNewItemInputMode('inherit');
    setNewItemIdLabel('');
    setNewItemServerIdLabel('');
    setAddItemOpen(false);
    onNotify(
      `${selectedGame.title} (${cleanHeading}) ထဲသို့ Item အသစ်ထည့်သွင်းပြီးပါပြီ။`,
      'success',
    );
  };

  const handleImageFileUpload = async (
    file: File | undefined,
    onLoaded: (dataUrl: string) => void,
  ) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Image ဖိုင် (PNG/JPG) သာ ရွေးချယ်ပါ။', 'warn');
      return;
    }
    try {
      const dataUrl = await compressImageToDataUrl(file, 420);
      onLoaded(dataUrl);
      onNotify('ပုံ Upload တင်ပြီးပါပြီ။', 'success');
    } catch {
      onNotify('ပုံဖတ်ရှုရာတွင် အမှားဖြစ်ပေါ်ပါသည်။', 'error');
    }
  };

  const resolveThemeId = (brandBg: string, brandText: string) => {
    const found = PAYMENT_THEME_PRESETS.find(
      (p) => p.brandBg === brandBg && p.brandText === brandText,
    );
    return found?.id || 'blue';
  };

  const handlePaymentLogoUpload = async (
    mode: 'new' | 'edit',
    file: File | undefined,
  ) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Logo Image ဖိုင် (PNG/JPG/WebP) သာ ရွေးချယ်ပါ။', 'warn');
      return;
    }
    if (mode === 'new') setIsUploadingNewPayLogo(true);
    else setIsUploadingEditPayLogo(true);
    try {
      const logoDataUrl = await compressLogoToDataUrl(file, 160);
      let finalLogoUrl = logoDataUrl;
      if (isSupabaseConfigured) {
        try {
          const blob = await dataUrlToBlob(logoDataUrl);
          const uploaded = await uploadReceiptToStorage(blob, {
            folder: 'payment-logos',
            fileName: file.name,
          });
          finalLogoUrl = uploaded.publicUrl;
        } catch {
          // Fall back to compressed data URL if Storage upload is unavailable
        }
      }
      if (mode === 'new') {
        setNewPayLogoUrl(finalLogoUrl);
      } else {
        setEditPayLogoUrl(finalLogoUrl);
      }
      onNotify('Payment Logo ပုံကို Upload တင်ပြီးပါပြီ။ Save နှိပ်၍ သိမ်းဆည်းပါ။', 'success');
    } catch {
      onNotify('Payment Logo ပုံ Upload တင်ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။', 'error');
    } finally {
      if (mode === 'new') setIsUploadingNewPayLogo(false);
      else setIsUploadingEditPayLogo(false);
    }
  };

  const startEditPayment = (acc: PaymentAccount) => {
    setEditingPayId(acc.id);
    setEditPayProvider(acc.provider);
    setEditPayShortCode(acc.shortCode);
    setEditPayNumber(acc.accountNumber);
    setEditPayHolder(acc.accountName);
    setEditPayThemeId(resolveThemeId(acc.brandBg, acc.brandText));
    setEditPayGuide((acc.guideSteps || []).join('\n'));
    setEditPayLogoUrl(acc.logoUrl || '');
    setEditPayEnabled(acc.enabled !== false);
  };

  const handleSavePaymentEdit = (id: string) => {
    const provider = editPayProvider.trim();
    const accountNumber = editPayNumber.trim();
    const accountName = editPayHolder.trim();
    if (!provider || !accountNumber || !accountName) {
      onNotify(
        'Payment နာမည်၊ အကောင့်နံပါတ် နှင့် ငွေလွှဲနာမည် တို့ကို ပြည့်စုံစွာ ဖြည့်ပါ။',
        'warn',
      );
      return;
    }
    const theme =
      PAYMENT_THEME_PRESETS.find((t) => t.id === editPayThemeId) ||
      PAYMENT_THEME_PRESETS[0];
    const parsedSteps = editPayGuide
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const guideSteps =
      parsedSteps.length > 0
        ? parsedSteps
        : [
            `${provider} App ကိုဖွင့်ပြီး ${accountNumber} (${accountName}) သို့ လွှဲပေးပါ။`,
            'ငွေလွှဲပြေစာ Screenshot ကို Upload တင်ပြီး Submit နှိပ်ပါ။',
          ];

    onUpdatePaymentAccount(id, {
      provider,
      shortCode: editPayShortCode.trim() || provider.slice(0, 5),
      accountNumber,
      accountName,
      brandBg: theme.brandBg,
      brandText: theme.brandText,
      guideSteps,
      logoUrl: editPayLogoUrl.trim() || undefined,
      enabled: editPayEnabled,
    });
    setFailedAdminPayLogoIds((prev) => ({ ...prev, [id]: false }));
    setEditingPayId(null);
    onNotify(`${provider} အချက်အလက်များကို Update လုပ်ပြီးပါပြီ။`, 'success');
  };

  const handleAddPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const provider = newPayProvider.trim();
    const accountNumber = newPayNumber.trim();
    const accountName = newPayHolder.trim();
    if (!provider || !accountNumber || !accountName) {
      onNotify(
        'Payment နာမည်၊ ဖုန်း/အကောင့်နံပါတ် နှင့် ငွေလွှဲနာမည် ထည့်သွင်းပေးပါ။',
        'warn',
      );
      return;
    }
    const theme =
      PAYMENT_THEME_PRESETS.find((t) => t.id === newPayThemeId) ||
      PAYMENT_THEME_PRESETS[0];
    const parsedSteps = newPayGuide
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const guideSteps =
      parsedSteps.length > 0
        ? parsedSteps
        : [
            `${provider} ကိုဖွင့်ပြီး "Transfer" ကို နှိပ်ပါ။`,
            `${accountNumber} (${accountName}) သို့ ဖြည့်သွင်းလိုသော MMK ပမာဏကို လွှဲပေးပါ။`,
            'ငွေလွှဲပြေစာ Screenshot ပုံကို Upload တင်ပြီး Submit ပြုလုပ်ပါ။',
          ];

    onAddPaymentAccount({
      provider,
      shortCode: newPayShortCode.trim() || provider.slice(0, 5),
      accountNumber,
      accountName,
      brandBg: theme.brandBg,
      brandText: theme.brandText,
      guideSteps,
      logoUrl: newPayLogoUrl.trim() || undefined,
      enabled: newPayEnabled,
    });

    setNewPayProvider('');
    setNewPayShortCode('');
    setNewPayNumber('');
    setNewPayHolder('');
    setNewPayGuide('');
    setNewPayLogoUrl('');
    setNewPayEnabled(true);
    setAddPayOpen(false);
    onNotify(`${provider} Payment Channel အသစ်ထည့်သွင်းပြီးပါပြီ။`, 'success');
  };

  const startEditPromo = (slide: PromoSlide) => {
    setEditingPromoId(slide.id);
    setEditPromoKicker(slide.kicker);
    setEditPromoTitle(slide.title);
    setEditPromoSubtitle(slide.subtitle);
    setEditPromoActionType(slide.actionType);
    setEditPromoTargetGameId(slide.targetGameId || editableGames[0]?.id || '');
    setEditPromoCtaLabel(slide.ctaLabel);
    setEditPromoImage(slide.image || DEFAULT_PROMO_IMAGE);
  };

  const handleSavePromoEdit = (id: string) => {
    if (!editPromoTitle.trim()) {
      onNotify('Promotion Headline Title ထည့်သွင်းပေးပါ။', 'warn');
      return;
    }
    onUpdatePromoSlide(id, {
      kicker: editPromoKicker.trim() || 'Special Promotion',
      title: editPromoTitle.trim(),
      subtitle: editPromoSubtitle.trim(),
      actionType: editPromoActionType,
      targetGameId:
        editPromoActionType === 'game'
          ? editPromoTargetGameId || editableGames[0]?.id
          : undefined,
      ctaLabel: editPromoCtaLabel.trim() || 'Top-Up Now',
      image: editPromoImage.trim() || undefined,
    });
    setEditingPromoId(null);
    onNotify('Promotion Banner ကို Update လုပ်ပြီးပါပြီ။', 'success');
  };

  const handleAddPromo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPromoTitle.trim()) {
      onNotify('Promotion Headline Title ထည့်သွင်းပေးပါ။', 'warn');
      return;
    }
    onAddPromoSlide({
      kicker: newPromoKicker.trim() || 'Special Promotion',
      title: newPromoTitle.trim(),
      subtitle: newPromoSubtitle.trim(),
      actionType: newPromoActionType,
      targetGameId:
        newPromoActionType === 'game'
          ? newPromoTargetGameId || editableGames[0]?.id
          : undefined,
      ctaLabel: newPromoCtaLabel.trim() || 'Top-Up Now',
      image: newPromoImage.trim() || DEFAULT_PROMO_IMAGE,
    });
    setNewPromoKicker('');
    setNewPromoTitle('');
    setNewPromoSubtitle('');
    setNewPromoCtaLabel('Top-Up Now');
    setNewPromoImage(DEFAULT_PROMO_IMAGE);
    setAddPromoOpen(false);
    onNotify('Promotion Slide အသစ်ထည့်သွင်းပြီးပါပြီ။', 'success');
  };

  const persistMainBanner = (
    nextEnabled: boolean,
    nextIntervalSeconds: number,
    nextCards: MainBannerCard[],
  ) => {
    const cleanInterval = clampBannerIntervalSeconds(nextIntervalSeconds);
    const nextBanner: MainBannerSettings = resolveMainBannerSettings({
      enabled: nextEnabled,
      slideIntervalSeconds: cleanInterval,
      cards: nextCards,
    });
    onUpdateShopSettings({ mainBanner: nextBanner });
  };

  const handleBannerCardImageUpload = async (
    mode: 'new' | 'edit',
    file: File | undefined,
  ) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Image ဖိုင် (PNG/JPG/WebP) သာ ရွေးချယ်ပါ။', 'warn');
      return;
    }
    if (mode === 'new') setIsUploadingNewBannerImg(true);
    else setIsUploadingEditBannerImg(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, 900);
      let finalUrl = dataUrl;
      if (isSupabaseConfigured) {
        try {
          const blob = await dataUrlToBlob(dataUrl);
          const uploaded = await uploadReceiptToStorage(blob, {
            folder: 'banners',
            fileName: file.name,
          });
          finalUrl = uploaded.publicUrl;
        } catch {
          // Fallback to compressed data URL if Storage bucket is unavailable
        }
      }
      const detectedFromFile = detectBannerSeason({ src: file.name });
      if (mode === 'new') {
        setNewBannerImageInput(finalUrl);
        if (detectedFromFile !== 'none' && newBannerSeasonalTheme === 'auto') {
          setNewBannerSeasonalTheme(detectedFromFile);
        }
      } else {
        setEditBannerImageInput(finalUrl);
        if (detectedFromFile !== 'none' && editBannerSeasonalTheme === 'auto') {
          setEditBannerSeasonalTheme(detectedFromFile);
        }
      }
      onNotify('Banner ပုံကို Upload တင်ပြီးပါပြီ။ Save နှိပ်၍ သိမ်းဆည်းပါ။', 'success');
    } catch {
      onNotify('Banner ပုံ Upload တင်ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။', 'error');
    } finally {
      if (mode === 'new') setIsUploadingNewBannerImg(false);
      else setIsUploadingEditBannerImg(false);
    }
  };

  const handleSaveBannerInterval = (secondsOverride?: number) => {
    const nextInterval = clampBannerIntervalSeconds(
      secondsOverride ?? bannerSlideIntervalInput,
    );
    setBannerSlideIntervalInput(nextInterval);
    persistMainBanner(bannerEnabledInput, nextInterval, bannerCards);
    onNotify(
      `Banner Auto-Slide Timer ကို ${nextInterval} စက္ကန့်အဖြစ် Supabase သို့ သိမ်းဆည်းပြီးပါပြီ။`,
      'success',
    );
  };

  const handleToggleMainBannerVisible = () => {
    const nextEnabled = !bannerEnabledInput;
    setBannerEnabledInput(nextEnabled);
    persistMainBanner(nextEnabled, bannerSlideIntervalInput, bannerCards);
    onNotify(
      nextEnabled
        ? 'Main Promotional Banner ကို Storefront တွင် ပြသထားပါပြီ။'
        : 'Main Promotional Banner ကို Storefront မှ ဝှက်ထားလိုက်ပါပြီ။',
      'info',
    );
  };

  const handleAddBannerCard = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = newBannerTitleInput.trim();
    if (!cleanTitle) {
      onNotify('Banner ခေါင်းစဉ် (Title) ထည့်သွင်းပေးပါ။', 'warn');
      return;
    }
    const newCard: MainBannerCard = {
      id: `banner-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      enabled: newBannerEnabledInput,
      badgeText: newBannerBadgeInput.trim(),
      title: cleanTitle,
      announcementText: newBannerAnnouncementInput.trim(),
      ...(newBannerImageInput.trim() ? { imageUrl: newBannerImageInput.trim() } : {}),
      ...(newBannerSeasonalTheme !== 'auto'
        ? { seasonalTheme: newBannerSeasonalTheme }
        : {}),
    };
    const nextCards = [...bannerCards, newCard];
    setBannerCards(nextCards);
    persistMainBanner(bannerEnabledInput, bannerSlideIntervalInput, nextCards);
    setNewBannerBadgeInput('');
    setNewBannerTitleInput('');
    setNewBannerAnnouncementInput('');
    setNewBannerImageInput('');
    setNewBannerSeasonalTheme('auto');
    setNewBannerEnabledInput(true);
    setAddBannerCardOpen(false);
    onNotify('Banner Card အသစ်ကို ထည့်သွင်းပြီး Supabase သို့ သိမ်းဆည်းပြီးပါပြီ။', 'success');
  };

  const startEditBannerCard = (card: MainBannerCard) => {
    setConfirmDeleteBannerCardId(null);
    setEditingBannerCardId(card.id);
    setEditBannerBadgeInput(card.badgeText || '');
    setEditBannerTitleInput(card.title || '');
    setEditBannerAnnouncementInput(card.announcementText || '');
    setEditBannerImageInput(card.imageUrl || '');
    setEditBannerSeasonalTheme(normalizeBannerSeasonSetting(card.seasonalTheme));
    setEditBannerEnabledInput(card.enabled !== false);
  };

  const handleSaveBannerCardEdit = (cardId: string) => {
    const cleanTitle = editBannerTitleInput.trim();
    if (!cleanTitle) {
      onNotify('Banner ခေါင်းစဉ် (Title) ထည့်သွင်းပေးပါ။', 'warn');
      return;
    }
    const nextCards = bannerCards.map((card) =>
      card.id === cardId
        ? {
            ...card,
            enabled: editBannerEnabledInput,
            badgeText: editBannerBadgeInput.trim(),
            title: cleanTitle,
            announcementText: editBannerAnnouncementInput.trim(),
            ...(editBannerImageInput.trim()
              ? { imageUrl: editBannerImageInput.trim() }
              : { imageUrl: undefined }),
            ...(editBannerSeasonalTheme !== 'auto'
              ? { seasonalTheme: editBannerSeasonalTheme }
              : { seasonalTheme: undefined }),
          }
        : card,
    );
    setBannerCards(nextCards);
    persistMainBanner(bannerEnabledInput, bannerSlideIntervalInput, nextCards);
    setEditingBannerCardId(null);
    onNotify('Banner Card ကို Update လုပ်ပြီး Supabase သို့ သိမ်းဆည်းပြီးပါပြီ။', 'success');
  };

  const handleToggleBannerCardEnabled = (cardId: string) => {
    const nextCards = bannerCards.map((card) =>
      card.id === cardId ? { ...card, enabled: !(card.enabled !== false) } : card,
    );
    setBannerCards(nextCards);
    persistMainBanner(bannerEnabledInput, bannerSlideIntervalInput, nextCards);
    const updated = nextCards.find((c) => c.id === cardId);
    onNotify(
      updated?.enabled
        ? 'Banner Card ကို Carousel တွင် ပြသထားပါပြီ။'
        : 'Banner Card ကို Carousel မှ ဝှက်ထားလိုက်ပါပြီ။',
      'info',
    );
  };

  const handleMoveBannerCard = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= bannerCards.length) return;
    const nextCards = [...bannerCards];
    const [moved] = nextCards.splice(index, 1);
    nextCards.splice(target, 0, moved);
    setBannerCards(nextCards);
    persistMainBanner(bannerEnabledInput, bannerSlideIntervalInput, nextCards);
  };

  const handleDeleteBannerCard = (cardId: string) => {
    const nextCards = bannerCards.filter((card) => card.id !== cardId);
    setBannerCards(nextCards);
    if (editingBannerCardId === cardId) setEditingBannerCardId(null);
    setConfirmDeleteBannerCardId(null);
    persistMainBanner(bannerEnabledInput, bannerSlideIntervalInput, nextCards);
    onNotify('Banner Card ကို ဖျက်ပြီး Supabase သို့ သိမ်းဆည်းပြီးပါပြီ။', 'info');
  };

  const handleResetMainBanner = () => {
    const defaultCards = (DEFAULT_MAIN_BANNER.cards || []).map((c) => ({ ...c }));
    const defaultInterval = clampBannerIntervalSeconds(
      DEFAULT_MAIN_BANNER.slideIntervalSeconds,
    );
    setBannerEnabledInput(DEFAULT_MAIN_BANNER.enabled);
    setBannerSlideIntervalInput(defaultInterval);
    setBannerCards(defaultCards);
    setEditingBannerCardId(null);
    setConfirmDeleteBannerCardId(null);
    persistMainBanner(DEFAULT_MAIN_BANNER.enabled, defaultInterval, defaultCards);
    onNotify('Main Promotional Banner ကို Default အတိုင်း ပြန်လည်သတ်မှတ်ပြီးပါပြီ။', 'info');
  };

  const handleAddNewsEvent = (e: React.FormEvent) => {
    e.preventDefault();
    const gameName = newNewsGameName.trim();
    const title = newNewsTitle.trim();
    if (!gameName || !title) {
      onNotify('Game Name နှင့် Headline Title တို့ကို ဖြည့်သွင်းပါ။', 'warn');
      return;
    }
    const nextItem: NewsEventItem = {
      id: `ne-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      gameName,
      dateRange: newNewsDateRange.trim(),
      highlight: newNewsHighlight.trim(),
      title,
      summary: newNewsSummary.trim(),
      ...(newNewsTargetGameId.trim() ? { targetGameId: newNewsTargetGameId.trim() } : {}),
      ...(newNewsCtaLabel.trim() ? { ctaLabel: newNewsCtaLabel.trim() } : {}),
    };
    const nextList = [nextItem, ...safeNewsEvents];
    onUpdateShopSettings({ newsEvents: nextList });
    setNewNewsGameName('');
    setNewNewsDateRange('');
    setNewNewsHighlight('Instant Delivery');
    setNewNewsTitle('');
    setNewNewsSummary('');
    setNewNewsTargetGameId('');
    setNewNewsCtaLabel('');
    setAddNewsOpen(false);
    onNotify('Game News & Event ကတ်အသစ်ကို သိမ်းဆည်းပြီးပါပြီ။', 'success');
  };

  const startEditNewsEvent = (ev: NewsEventItem) => {
    setEditingNewsId(ev.id);
    setConfirmDeleteNewsId(null);
    setEditNewsGameName(ev.gameName || '');
    setEditNewsDateRange(ev.dateRange || '');
    setEditNewsHighlight(ev.highlight || '');
    setEditNewsTitle(ev.title || '');
    setEditNewsSummary(ev.summary || '');
    setEditNewsTargetGameId(ev.targetGameId || '');
    setEditNewsCtaLabel(ev.ctaLabel || '');
  };

  const handleSaveNewsEventEdit = (id: string) => {
    const gameName = editNewsGameName.trim();
    const title = editNewsTitle.trim();
    if (!gameName || !title) {
      onNotify('Game Name နှင့် Headline Title တို့ကို ဖြည့်သွင်းပါ။', 'warn');
      return;
    }
    const nextList: NewsEventItem[] = safeNewsEvents.map((item) => {
      if (item.id !== id) return item;
      return {
        id: item.id,
        gameName,
        dateRange: editNewsDateRange.trim(),
        highlight: editNewsHighlight.trim(),
        title,
        summary: editNewsSummary.trim(),
        ...(editNewsTargetGameId.trim() ? { targetGameId: editNewsTargetGameId.trim() } : {}),
        ...(editNewsCtaLabel.trim() ? { ctaLabel: editNewsCtaLabel.trim() } : {}),
      };
    });
    onUpdateShopSettings({ newsEvents: nextList });
    setEditingNewsId(null);
    onNotify('News & Event ကတ်ကို Update လုပ်ပြီးပါပြီ။', 'success');
  };

  const handleDeleteNewsEvent = (id: string) => {
    const nextList = safeNewsEvents.filter((item) => item.id !== id);
    onUpdateShopSettings({ newsEvents: nextList });
    if (editingNewsId === id) setEditingNewsId(null);
    setConfirmDeleteNewsId(null);
    onNotify('News & Event ကတ်ကို ဖျက်လိုက်ပါပြီ။', 'info');
  };

  const handleMoveNewsEvent = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= safeNewsEvents.length) return;
    const nextList = safeNewsEvents.slice();
    const [moved] = nextList.splice(index, 1);
    nextList.splice(targetIndex, 0, moved);
    onUpdateShopSettings({ newsEvents: nextList });
    onNotify('News & Event ကတ်အစီအစဉ်ကို ပြောင်းလဲသိမ်းဆည်းပြီးပါပြီ။', 'success');
  };

  const handleResetNewsEventsDefaults = () => {
    const defaults = resolveNewsEvents(undefined);
    setEditingNewsId(null);
    setConfirmDeleteNewsId(null);
    onUpdateShopSettings({ newsEvents: defaults });
    onNotify('Game News & Events ကတ်များကို Default အတိုင်း ပြန်လည်ထည့်သွင်းပြီးပါပြီ။', 'info');
  };

  const startEditVipLevel = (tier: VipTier) => {
    setEditingVipId(tier.id);
    setConfirmDeleteVipId(null);
    setEditVipName(tier.name);
    setEditVipRequiredMmk(String(tier.requiredAmountMmk));
    setEditVipDiscountPercent(String(tier.discountPercent));
    setEditVipBonusMmk(String(tier.bonusAmountMmk ?? 0));
    setEditVipColor(tier.badgeColor || 'amber');
    setEditVipIcon(tier.badgeIcon || '⭐');
    setEditVipEnabled(tier.enabled !== false);
  };

  const handleSaveVipEdit = (id: string) => {
    const cleanName = editVipName.trim().slice(0, 40);
    const reqAmount = Math.round(
      Number(editVipRequiredMmk.replace(/,/g, '').replace(/[^0-9.]/g, '')),
    );
    const discountPct = Number(editVipDiscountPercent);
    const bonusAmount =
      editVipBonusMmk.trim() === ''
        ? 0
        : Math.round(
            Number(editVipBonusMmk.replace(/,/g, '').replace(/[^0-9.]/g, '')),
          );
    if (!cleanName) {
      onNotify('VIP Level နာမည် ထည့်သွင်းပေးပါ (ဥပမာ VIP 1)။', 'warn');
      return;
    }
    if (!Number.isFinite(reqAmount) || reqAmount < 0) {
      onNotify('လိုအပ်သည့် ငွေပမာဏ (MMK) ကို မှန်ကန်စွာ ထည့်ပါ။', 'warn');
      return;
    }
    if (!Number.isFinite(discountPct) || discountPct < 0 || discountPct > 90) {
      onNotify('Discount (%) ကို 0 မှ 90 ကြား ထည့်သွင်းပါ။', 'warn');
      return;
    }
    if (!Number.isFinite(bonusAmount) || bonusAmount < 0) {
      onNotify('VIP Bonus ပမာဏ (MMK) ကို 0 နှင့်အထက် ထည့်သွင်းပါ။', 'warn');
      return;
    }
    onUpdateVipLevel(id, {
      name: cleanName,
      requiredAmountMmk: Math.round(reqAmount),
      discountPercent: Math.round(discountPct * 100) / 100,
      bonusAmountMmk: Math.round(bonusAmount),
      badgeColor: editVipColor,
      badgeIcon: editVipIcon.trim().slice(0, 4) || '⭐',
      enabled: editVipEnabled,
    });
    setEditingVipId(null);
    onNotify(`${cleanName} VIP Settings ကို Update လုပ်ပြီးပါပြီ။`, 'success');
  };

  const handleAddVipLevel = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newVipName.trim().slice(0, 40);
    const reqAmount = Math.round(
      Number(newVipRequiredMmk.replace(/,/g, '').replace(/[^0-9.]/g, '')),
    );
    const discountPct = Number(newVipDiscountPercent);
    const bonusAmount =
      newVipBonusMmk.trim() === ''
        ? 0
        : Math.round(
            Number(newVipBonusMmk.replace(/,/g, '').replace(/[^0-9.]/g, '')),
          );
    if (!cleanName) {
      onNotify('VIP Level နာမည် ထည့်သွင်းပေးပါ (ဥပမာ VIP 2)။', 'warn');
      return;
    }
    if (!Number.isFinite(reqAmount) || reqAmount < 0) {
      onNotify('လိုအပ်သည့် ငွေပမာဏ (MMK) ကို မှန်ကန်စွာ ထည့်ပါ။', 'warn');
      return;
    }
    if (!Number.isFinite(discountPct) || discountPct < 0 || discountPct > 90) {
      onNotify('Discount (%) ကို 0 မှ 90 ကြား ထည့်သွင်းပါ။', 'warn');
      return;
    }
    if (!Number.isFinite(bonusAmount) || bonusAmount < 0) {
      onNotify('VIP Bonus ပမာဏ (MMK) ကို 0 နှင့်အထက် ထည့်သွင်းပါ။', 'warn');
      return;
    }

    onAddVipLevel({
      name: cleanName,
      requiredAmountMmk: Math.round(reqAmount),
      discountPercent: Math.round(discountPct * 100) / 100,
      bonusAmountMmk: Math.round(bonusAmount),
      badgeColor: newVipColor,
      badgeIcon: newVipIcon.trim().slice(0, 4) || '⭐',
      enabled: newVipEnabled,
    });

    setNewVipName('');
    setNewVipRequiredMmk('');
    setNewVipDiscountPercent('');
    setNewVipBonusMmk('');
    setNewVipColor('amber');
    setNewVipIcon('⭐');
    setNewVipEnabled(true);
    setAddVipOpen(false);
    onNotify(`${cleanName} VIP Level အသစ် ထည့်သွင်းပြီးပါပြီ။`, 'success');
  };

  const handleSaveSpinGeneral = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = spinTitleInput.trim().slice(0, 60) || 'Lucky Spin Wheel';
    const cleanSubtitle =
      spinSubtitleInput.trim().slice(0, 120) ||
      'ကံစမ်းမဲဘီးလှည့်ပြီး Wallet Bonus ရယူပါ';
    const limitNum = Math.max(
      0,
      Math.min(100, Math.floor(Number(spinDailyLimitInput) || 0)),
    );
    const maxCapNum = Math.max(
      0,
      Math.min(100, Math.floor(Number(spinMaxPerDayInput) || 0)),
    );
    onUpdateSpinWheelSettings({
      title: cleanTitle,
      subtitle: cleanSubtitle,
      dailyLimitPerUser: limitNum,
      maxSpinsPerDay: maxCapNum,
      guaranteedSegmentId: null,
    });
    onNotify('Lucky Spin Wheel settings saved.', 'success');
  };

  const handleSaveMaxSpinsPerDay = () => {
    const maxCapNum = Math.max(
      0,
      Math.min(100, Math.floor(Number(spinMaxPerDayInput) || 0)),
    );
    onUpdateSpinWheelSettings({
      maxSpinsPerDay: maxCapNum,
    });
    onNotify(
      maxCapNum === 0
        ? 'Max Spins Per Day ကို Rule အတိုင်း (No extra cap) သတ်မှတ်ပြီးပါပြီ။'
        : `တစ်နေ့တာ အများဆုံး Spin လှည့်ခွင့်ကို ${maxCapNum} ကြိမ် သတ်မှတ်ပြီးပါပြီ။`,
      'success',
    );
  };

  const handleAddSpinDepositRule = (e: React.FormEvent) => {
    e.preventDefault();
    const minDeposit = Math.round(
      Number(newRuleMinDepositInput.replace(/,/g, '').replace(/[^0-9.]/g, '')) || 0,
    );
    const spinCount = Math.floor(Number(newRuleSpinsInput) || 0);
    if (!Number.isFinite(minDeposit) || minDeposit <= 0) {
      onNotify(
        'အနည်းဆုံး နေ့စဉ်ငွေသွင်းပမာဏ (MMK) ကို မှန်ကန်စွာ ထည့်သွင်းပါ။',
        'warn',
      );
      return;
    }
    if (!Number.isFinite(spinCount) || spinCount < 1 || spinCount > 100) {
      onNotify('လှည့်ခွင့်အကြိမ်အရေအတွက် (1 - 100) ထည့်သွင်းပါ။', 'warn');
      return;
    }

    const newRule: SpinDepositRule = {
      id: `spin-rule-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      minDailyDepositMmk: minDeposit,
      spinCount,
      enabled: newRuleEnabled,
    };

    const nextRules = [...safeSpinDepositRules, newRule].sort(
      (a, b) => a.minDailyDepositMmk - b.minDailyDepositMmk,
    );
    onUpdateSpinWheelSettings({
      depositRules: nextRules,
    });
    setNewRuleMinDepositInput('');
    setNewRuleSpinsInput('1');
    setNewRuleEnabled(true);
    setAddSpinRuleOpen(false);
    onNotify(
      `${formatMmk(minDeposit)} → ${spinCount} ကြိမ် Rule အသစ် ထည့်သွင်းပြီးပါပြီ။`,
      'success',
    );
  };

  const startEditSpinRule = (rule: SpinDepositRule) => {
    setEditingSpinRuleId(rule.id);
    setEditRuleMinDepositInput(String(rule.minDailyDepositMmk));
    setEditRuleSpinsInput(String(rule.spinCount));
    setEditRuleEnabled(rule.enabled !== false);
  };

  const handleSaveSpinRuleEdit = (id: string) => {
    const minDeposit = Math.round(
      Number(editRuleMinDepositInput.replace(/,/g, '').replace(/[^0-9.]/g, '')) || 0,
    );
    const spinCount = Math.floor(Number(editRuleSpinsInput) || 0);
    if (!Number.isFinite(minDeposit) || minDeposit <= 0) {
      onNotify(
        'အနည်းဆုံး နေ့စဉ်ငွေသွင်းပမာဏ (MMK) ကို မှန်ကန်စွာ ထည့်သွင်းပါ။',
        'warn',
      );
      return;
    }
    if (!Number.isFinite(spinCount) || spinCount < 1 || spinCount > 100) {
      onNotify('လှည့်ခွင့်အကြိမ်အရေအတွက် (1 - 100) ထည့်သွင်းပါ။', 'warn');
      return;
    }

    const nextRules = safeSpinDepositRules
      .map((rule) =>
        rule.id === id
          ? {
              ...rule,
              minDailyDepositMmk: minDeposit,
              spinCount,
              enabled: editRuleEnabled,
            }
          : rule,
      )
      .sort((a, b) => a.minDailyDepositMmk - b.minDailyDepositMmk);

    onUpdateSpinWheelSettings({
      depositRules: nextRules,
    });
    setEditingSpinRuleId(null);
    onNotify(
      `${formatMmk(minDeposit)} → ${spinCount} ကြိမ် Rule ကို Update လုပ်ပြီးပါပြီ။`,
      'success',
    );
  };

  const handleAddSpinSegment = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLabel = newSpinLabel.trim().slice(0, 32);
    const bonusNum = Math.max(
      0,
      Math.round(Number(newSpinBonusMmk.replace(/,/g, '').replace(/[^0-9.]/g, '')) || 0),
    );
    const weightNum = Math.max(
      0,
      Math.min(1000, Math.round((Number(newSpinWeight) || 0) * 10) / 10),
    );
    if (!cleanLabel) {
      onNotify('ဆုနာမည် (Prize Label) ထည့်သွင်းပေးပါ (ဥပမာ 100 MMK)။', 'warn');
      return;
    }
    const newSegment: SpinWheelSegment = {
      id: `spin-seg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      label: cleanLabel,
      bonusAmountMmk: bonusNum,
      weight: weightNum,
      color: sanitizeHexColor(newSpinColor, '#f59e0b'),
      enabled: newSpinEnabled,
    };
    onUpdateSpinWheelSettings({
      segments: [...safeSpinSegments, newSegment],
      guaranteedSegmentId: null,
    });
    setNewSpinLabel('');
    setNewSpinBonusMmk('');
    setNewSpinWeight('0');
    setNewSpinColor(
      SPIN_WHEEL_COLOR_PALETTE[
        (safeSpinSegments.length + 1) % SPIN_WHEEL_COLOR_PALETTE.length
      ].hex,
    );
    setNewSpinEnabled(true);
    setAddSpinSegOpen(false);
    onNotify(`${cleanLabel} Spin Slot အသစ် ထည့်သွင်းပြီးပါပြီ။`, 'success');
  };

  const startEditSpinSegment = (seg: SpinWheelSegment) => {
    setEditingSpinSegId(seg.id);
    setConfirmDeleteSpinSegId(null);
    setEditSpinLabel(seg.label);
    setEditSpinBonusMmk(String(seg.bonusAmountMmk ?? 0));
    setEditSpinWeight(String(seg.weight ?? 0));
    setEditSpinColor(sanitizeHexColor(seg.color, '#f59e0b'));
    setEditSpinEnabled(seg.enabled !== false);
  };

  const handleSaveSpinSegmentEdit = (id: string) => {
    const cleanLabel = editSpinLabel.trim().slice(0, 32);
    const bonusNum = Math.max(
      0,
      Math.round(Number(editSpinBonusMmk.replace(/,/g, '').replace(/[^0-9.]/g, '')) || 0),
    );
    const weightNum = Math.max(
      0,
      Math.min(1000, Math.round((Number(editSpinWeight) || 0) * 10) / 10),
    );
    if (!cleanLabel) {
      onNotify('ဆုနာမည် (Prize Label) ထည့်သွင်းပေးပါ။', 'warn');
      return;
    }
    const nextSegments = safeSpinSegments.map((seg) =>
      seg.id === id
        ? {
            ...seg,
            label: cleanLabel,
            bonusAmountMmk: bonusNum,
            weight: weightNum,
            color: sanitizeHexColor(editSpinColor, '#f59e0b'),
            enabled: editSpinEnabled,
          }
        : seg,
    );
    onUpdateSpinWheelSettings({
      segments: nextSegments,
      guaranteedSegmentId: null,
    });
    setEditingSpinSegId(null);
    onNotify(`${cleanLabel} Spin Slot ကို Update လုပ်ပြီးပါပြီ။`, 'success');
  };

  const currentServerPackages = selectedGame?.packages?.[selectedServer] || [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 sm:p-4"
    >
      <div
        className={`w-full max-w-[430px] ${
          unlocked ? 'sm:max-w-2xl' : 'sm:max-w-sm'
        } bg-[var(--bg-page)] rounded-t-3xl sm:rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col`}
      >
        <div className="sm:hidden w-10 h-1.5 bg-[var(--border-strong)] rounded-full mx-auto mt-2.5" />

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-soft)] bg-[var(--bg-surface)] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[var(--theme-header-pill-bg)] text-[var(--theme-header-pill-ink)] flex items-center justify-center shrink-0">
              {unlocked ? (
                <ShieldCheck className="w-4 h-4" />
              ) : (
                <KeyRound className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="admin-modal-title"
                className="text-sm font-bold text-[var(--ink-main)] truncate"
              >
                {unlocked ? 'Shop Owner Workspace' : 'Verification'}
              </h2>
              <p className="text-[11px] text-[var(--ink-muted)] truncate">
                {unlocked
                  ? 'Approvals · Store Theme · Payments · Items & Slots'
                  : 'Enter access code'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {unlocked && (
              <>
                {isSupabaseConfigured && onRefreshCloud && (
                  <button
                    type="button"
                    disabled={isSyncingCloud}
                    onClick={async () => {
                      const ok = await onRefreshCloud();
                      onNotify(
                        ok ? 'Cloud data synced.' : 'Unable to reach Supabase right now.',
                        ok ? 'success' : 'warn',
                      );
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#ecfdf5] border border-emerald-200 text-[11px] font-bold text-[#15803d] hover:bg-emerald-100 cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${isSyncingCloud ? 'animate-spin' : ''}`}
                    />
                    <span>{isSyncingCloud ? 'Syncing' : 'Sync'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setErrorLogOpen((prev) => !prev)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                    activeCapturedErrorCount > 0 || errorLogOpen
                      ? 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100'
                      : 'bg-[var(--bg-subtle)] border-[var(--border-strong)] text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                  }`}
                >
                  <AlertCircle className="w-3 h-3" />
                  <span>
                    {activeCapturedErrorCount > 0
                      ? `Errors (${activeCapturedErrorCount})`
                      : 'Error Log'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenPinSection}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-pill)] border border-[var(--border-strong)] text-[11px] font-bold text-[var(--bg-pill-ink)] hover:brightness-95 cursor-pointer whitespace-nowrap"
                >
                  <KeyRound className="w-3 h-3" />
                  <span>Change PIN</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onLockAdmin?.();
                    setUnlocked(false);
                    setPinInput('');
                    resetPinChangeForm();
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[11px] font-bold text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer whitespace-nowrap"
                >
                  <Lock className="w-3 h-3" />
                  <span>Lock</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close"
              className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {!unlocked ? (
          /* Discreet Neutral Code Gate */
          <form onSubmit={handleUnlock} className="p-4 space-y-3.5 bg-[var(--bg-surface)]">
            <div>
              <label
                htmlFor="access-code-input"
                className="block text-[11px] font-bold text-[var(--ink-muted)] mb-1"
              >
                Code
              </label>
              <input
                id="access-code-input"
                type="password"
                autoComplete="current-password"
                autoFocus
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="••••"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] font-mono-num text-sm font-bold tracking-widest text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
              />
            </div>

            <button
              type="submit"
              disabled={isCheckingPin}
              className="w-full h-11 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold hover:brightness-95 cursor-pointer disabled:opacity-60"
            >
              {isCheckingPin ? 'Checking...' : 'Continue'}
            </button>
          </form>
        ) : (
          /* Unlocked Admin Workspace */
          <div className="p-4 overflow-y-auto space-y-3.5">
            {/* Admin Workspace Navigation */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 p-1 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl">
              <button
                type="button"
                onClick={() => setActiveTab('recharges')}
                className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeTab === 'recharges'
                    ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                }`}
              >
                <WalletCards className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Recharges ({pendingRechargesCount})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('orders')}
                className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeTab === 'orders'
                    ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                }`}
              >
                <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Orders ({pendingOrdersCount})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('catalog')}
                className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeTab === 'catalog'
                    ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                }`}
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Items</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('vip')}
                className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeTab === 'vip'
                    ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                }`}
              >
                <Crown className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">VIP ({safeVipLevels.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('payments')}
                className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeTab === 'payments'
                    ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                }`}
              >
                <Landmark className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Payments ({safePaymentAccounts.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('promos')}
                className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeTab === 'promos'
                    ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                }`}
              >
                <Megaphone className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Promos ({safePromoSlides.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('newsbanner')}
                className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeTab === 'newsbanner'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'text-purple-700 hover:bg-purple-50'
                }`}
              >
                <Newspaper className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">News &amp; Banner</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('seasonal')}
                className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeTab === 'seasonal'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-amber-700 hover:bg-amber-50'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Seasonal FX</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('avatars')}
                className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeTab === 'avatars'
                    ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                }`}
              >
                <UserCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  Avatars ({(shopSettings?.avatarPresets || []).filter((a) => a.isActive).length})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('referrals')}
                className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeTab === 'referrals'
                    ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                }`}
              >
                <Gift className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Referrals ({adminReferrals.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('giftcodes')}
                className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeTab === 'giftcodes'
                    ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Gift Codes</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('spinwheel')}
                className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeTab === 'spinwheel'
                    ? 'bg-amber-500 text-white shadow-xs'
                    : 'text-amber-700 hover:bg-amber-50'
                }`}
              >
                <Disc3 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Lucky Spin</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('gameshub')}
                className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeTab === 'gameshub'
                    ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                }`}
              >
                <Gamepad2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Games Hub (5)</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('wallets')}
                className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeTab === 'wallets'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-emerald-700 hover:bg-emerald-50'
                }`}
              >
                <Coins className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Wallets ({safeCustomerWallets.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('warnings')}
                className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeTab === 'warnings'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-amber-700 hover:bg-amber-50'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Warnings ({safeUserWarnings.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('banned')}
                className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeTab === 'banned'
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'text-red-700 hover:bg-red-50'
                }`}
              >
                <Ban className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Banned ({safeBannedUsers.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('shop')}
                className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeTab === 'shop'
                    ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                }`}
              >
                <Store className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Shop Info</span>
              </button>
            </div>

            <AdminErrorInspector
              forceOpen={errorLogOpen}
              onClosePanel={() => setErrorLogOpen(false)}
              onNotify={onNotify}
            />

            {isSupabaseConfigured && (adminSyncError || adminServiceRoleConfigured === false) && (
              <div
                role="alert"
                className="rounded-2xl bg-red-50 border border-red-200 p-3 flex items-start justify-between gap-2.5 flex-wrap text-red-900"
              >
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div className="text-[11px] leading-relaxed min-w-0">
                    <div className="font-extrabold">
                      {adminServiceRoleConfigured === false
                        ? 'Global Admin Sync Setup Required (SUPABASE_SERVICE_ROLE_KEY)'
                        : 'Admin Cloud Sync Error'}
                    </div>
                    <p className="text-red-800 mt-0.5 break-words">
                      {adminSyncError ||
                        'SUPABASE_SERVICE_ROLE_KEY မထည့်ရသေးပါသဖြင့် Customer အားလုံး၏ Order နှင့် Recharge များကို မဆွဲယူနိုင်သေးပါ။'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      const errText = formatErrorForAiFix({
                        id: 'admin-sync',
                        source: 'admin',
                        action: 'Admin Cloud Sync',
                        endpoint: '/api/admin/snapshot',
                        route: window.location.pathname,
                        message:
                          adminSyncError ||
                          'SUPABASE_SERVICE_ROLE_KEY missing on server environment.',
                        timestamp: new Date().toISOString(),
                        dismissed: false,
                      });
                      const ok = await copyTextToClipboard(errText);
                      if (ok) {
                        setCopiedSyncError(true);
                        window.setTimeout(() => setCopiedSyncError(false), 2000);
                        onNotify('Error details copied for AI Fix.', 'success');
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--ink-main)] text-white text-[11px] font-bold hover:brightness-110 cursor-pointer"
                  >
                    {copiedSyncError ? (
                      <Check className="w-3 h-3 text-emerald-300" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedSyncError ? 'Copied' : 'Copy Error for AI Fix'}</span>
                  </button>
                  {onRefreshCloud && (
                    <button
                      type="button"
                      disabled={isSyncingCloud}
                      onClick={() => void onRefreshCloud()}
                      className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-[11px] font-bold hover:bg-red-700 cursor-pointer disabled:opacity-60"
                    >
                      {isSyncingCloud ? 'Syncing...' : 'Retry'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* TAB 1: RECHARGES */}
            {activeTab === 'recharges' && (
              safeRecharges.length === 0 ? (
                <div className="bg-white border border-[#f3e4c3] rounded-2xl p-6 text-center text-xs text-[#786446]">
                  Recharge တင်သွင်းမှု မရှိသေးပါ။
                </div>
              ) : (
                <div className="space-y-2.5">
                  {safeRecharges.map((item) => {
                    const isConfirmed =
                      item.status === 'အတည်ပြုပြီး' || item.status === 'ပြီးစီးပါပြီ';
                    const isRejected = item.status === 'ပယ်ဖျက်ပြီး';
                    const isPending = !isConfirmed && !isRejected;
                    const hasBanIdentifier = Boolean(
                      item.userId || item.userPhone || item.userEmail,
                    );
                    const existingBan = hasBanIdentifier
                      ? findCustomerActiveBan({
                          userId: item.userId,
                          phone: item.userPhone,
                          email: item.userEmail,
                        })
                      : undefined;
                    const existingWarning = hasBanIdentifier
                      ? findCustomerHighestWarning({
                          userId: item.userId,
                          phone: item.userPhone,
                          email: item.userEmail,
                        })
                      : undefined;

                    return (
                      <div
                        key={item.id}
                        className="bg-white border border-[#f3e4c3] rounded-2xl p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0">
                            {item.screenshotPreview && (
                              <button
                                type="button"
                                onClick={() => setPreviewSlipUrl(item.screenshotPreview || null)}
                                className="relative w-12 h-12 rounded-xl overflow-hidden border border-[#e8cfa0] shrink-0 group cursor-pointer"
                                title="View payment slip"
                              >
                                <img
                                  src={item.screenshotPreview}
                                  alt={`Slip ${item.rechargeNo}`}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                                <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity">
                                  <Eye className="w-4 h-4" />
                                </span>
                              </button>
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-[#292012] font-mono-num">
                                <span>{item.rechargeNo}</span>
                                <span>·</span>
                                {item.provider === 'Admin Added' ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-100 border border-emerald-300 text-emerald-800 text-[10px] font-extrabold font-sans">
                                    Admin Added
                                  </span>
                                ) : (
                                  <span>{item.provider}</span>
                                )}
                              </div>
                              <div className="font-mono-num text-sm font-extrabold text-[#d97706]">
                                +{formatMmk(item.amountMmk)}
                              </div>
                              <div className="font-mono-num text-[10px] text-[#9c8665]">
                                {item.createdAt}
                                {item.userName ? ` · ${item.userName}` : ''}
                                {item.userPhone ? ` (${item.userPhone})` : ''}
                                {item.userEmail ? ` · ${item.userEmail}` : ''}
                              </div>
                              <div className="font-mono-num text-[10px] text-[#786446] mt-0.5">
                                ID: {item.rechargeNo} · status:{' '}
                                {isConfirmed ? 'approved' : isRejected ? 'rejected' : 'pending'} · credited:{' '}
                                {String(Boolean(item.credited))}
                              </div>
                            </div>
                          </div>

                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-bold shrink-0 ${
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
                        </div>

                        {item.provider === 'Admin Added' && item.adminNote && (
                          <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 px-3 py-1.5 text-[11px] text-emerald-800">
                            <span className="font-bold">မှတ်ချက်: </span>
                            <span>{item.adminNote}</span>
                          </div>
                        )}

                        {isRejected && item.adminNote && (
                          <div className="rounded-xl bg-red-50/70 border border-red-200 px-3 py-2 text-[11px] text-red-700">
                            <span className="font-bold">Admin မှတ်ချက်: </span>
                            <span>{item.adminNote}</span>
                          </div>
                        )}

                        {(isPending || (hasBanIdentifier && (onBanUser || onSendWarning || onDeductWallet))) && (
                          <div className="pt-2 border-t border-[#f3e4c3] flex flex-wrap items-center justify-end gap-2">
                            {isPending && item.screenshotPreview && (
                              <button
                                type="button"
                                onClick={() => setPreviewSlipUrl(item.screenshotPreview || null)}
                                className="px-3 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-[11px] font-bold text-[#292012] cursor-pointer mr-auto"
                              >
                                View Slip
                              </button>
                            )}
                            {hasBanIdentifier && onDeductWallet && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenQuickDeductModal({
                                    userId: item.userId,
                                    email: item.userEmail,
                                    phone: item.userPhone,
                                    userName: item.userName,
                                    sourceLabel: item.rechargeNo,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold hover:bg-emerald-100 cursor-pointer"
                              >
                                <MinusCircle className="w-3 h-3" />
                                <span>Deduct</span>
                              </button>
                            )}
                            {hasBanIdentifier && onSendWarning && (
                              <button
                                type="button"
                                onClick={() => {
                                  const nextLevel: UserWarningLevel =
                                    existingWarning?.warningLevel === 1 ? 2 : 1;
                                  setWarnModalLevelInput(nextLevel);
                                  setWarnModalReasonInput(DEFAULT_WARNING_REASON);
                                  setWarnModalCustomMessageInput('');
                                  setWarnModalTarget({
                                    userId: item.userId,
                                    email: item.userEmail,
                                    phone: item.userPhone,
                                    userName: item.userName,
                                    sourceLabel: item.rechargeNo,
                                  });
                                }}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                                  existingWarning
                                    ? 'bg-amber-100 border-amber-300 text-amber-900 hover:bg-amber-200/70'
                                    : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                                }`}
                              >
                                <AlertTriangle className="w-3 h-3" />
                                <span>
                                  {existingWarning
                                    ? `Warn (${getWarningShortBadge(existingWarning.warningLevel)})`
                                    : 'Warn'}
                                </span>
                              </button>
                            )}
                            {hasBanIdentifier && onBanUser && (
                              existingBan ? (
                                <button
                                  type="button"
                                  onClick={() => setActiveTab('banned')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-100 border border-red-300 text-red-800 text-[11px] font-bold cursor-pointer"
                                  title={`Banned: ${existingBan.reason}`}
                                >
                                  <Ban className="w-3 h-3" />
                                  <span>Account Banned</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBanModalReasonInput(DEFAULT_BAN_REASON);
                                    setBanModalTarget({
                                      userId: item.userId,
                                      email: item.userEmail,
                                      phone: item.userPhone,
                                      userName: item.userName,
                                      sourceLabel: item.rechargeNo,
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold hover:bg-red-100 cursor-pointer"
                                >
                                  <Ban className="w-3 h-3" />
                                  <span>Ban Account</span>
                                </button>
                              )
                            )}
                            {isPending && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectReasonInput('');
                                    setRejectTarget({ type: 'recharge', item });
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold hover:bg-red-100 cursor-pointer"
                                >
                                  Reject
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await onApproveRecharge(item.id);
                                      onNotify(
                                        `${item.rechargeNo} (${formatMmk(item.amountMmk)}) ပြီးစီးပါပြီ — Wallet ထဲသို့ ထည့်သွင်းပြီးပါပြီ။`,
                                        'success',
                                      );
                                    } catch (err) {
                                      onNotify(
                                        err instanceof Error ? err.message : 'Recharge approval failed',
                                        'error',
                                      );
                                    }
                                  }}
                                  className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#f59e0b] to-[#d97706] text-white text-[11px] font-bold hover:brightness-105 cursor-pointer"
                                >
                                  Verify &amp; ပြီးစီးပါပြီ
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )
            )}

            {/* TAB 2: ORDERS */}
            {activeTab === 'orders' && (
              safeOrders.length === 0 ? (
                <div className="bg-white border border-[#f3e4c3] rounded-2xl p-6 text-center text-xs text-[#786446]">
                  Order မှတ်တမ်း မရှိသေးပါ။
                </div>
              ) : (
                <div className="space-y-2.5">
                  {safeOrders.map((order) => {
                    const isConfirmed =
                      order.status === 'အတည်ပြုပြီး' || order.status === 'ပြီးစီးပါပြီ';
                    const isProcessing = order.status === 'လုပ်ဆောင်နေပါသည်';
                    const isRejected = order.status === 'ပယ်ဖျက်ပြီး';
                    const isActionable = !isConfirmed && !isRejected;
                    const hasBanIdentifier = Boolean(
                      order.userId || order.userPhone || order.userEmail,
                    );
                    const existingBan = hasBanIdentifier
                      ? findCustomerActiveBan({
                          userId: order.userId,
                          phone: order.userPhone,
                          email: order.userEmail,
                        })
                      : undefined;
                    const existingWarning = hasBanIdentifier
                      ? findCustomerHighestWarning({
                          userId: order.userId,
                          phone: order.userPhone,
                          email: order.userEmail,
                        })
                      : undefined;

                    return (
                      <div
                        key={order.id}
                        className="bg-white border border-[#f3e4c3] rounded-2xl p-3.5 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-mono-num text-xs font-extrabold text-[#292012]">
                              {order.orderNo} · {order.gameTitle}
                            </div>
                            <div className="text-xs font-semibold text-[#292012] mt-0.5">
                              {order.packageName} × {order.quantity} ({order.serverRegion})
                            </div>
                            <div className="font-mono-num text-[11px] text-[#786446] mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span>
                                ID: {formatOrderAccountValue(order.gameUserId, order.gameServerId)} ·{' '}
                              </span>
                              {order.playerName && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[#15803d] text-[10px] font-bold">
                                  Name: {order.playerName}
                                </span>
                              )}
                              <span className="font-bold text-[#d97706]">
                                {formatMmk(order.totalPriceMmk)}
                              </span>
                              {order.discountAmountMmk && order.discountAmountMmk > 0 ? (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[#15803d] text-[10px] font-bold">
                                  {order.vipLevelName || 'VIP'} -{order.discountPercent}% (-{formatMmk(order.discountAmountMmk)})
                                </span>
                              ) : null}
                            </div>
                            <div className="font-mono-num text-[10px] text-[#9c8665] mt-0.5">
                              {order.createdAt}
                              {order.userName ? ` · ${order.userName}` : ''}
                              {order.userPhone ? ` (${order.userPhone})` : ''}
                              {order.userEmail ? ` · ${order.userEmail}` : ''}
                            </div>
                          </div>

                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-bold shrink-0 ${
                              isConfirmed
                                ? 'text-[#15803d]'
                                : isRejected
                                  ? 'text-red-600'
                                  : isProcessing
                                    ? 'text-sky-700'
                                    : 'text-[#b45309]'
                            }`}
                          >
                            {isConfirmed ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : isRejected ? (
                              <XCircle className="w-3.5 h-3.5" />
                            ) : isProcessing ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Clock className="w-3.5 h-3.5" />
                            )}
                            <span>{isConfirmed ? 'ပြီးစီးပါပြီ' : order.status}</span>
                          </span>
                        </div>

                        {isRejected && order.adminNote && (
                          <div className="rounded-xl bg-red-50/70 border border-red-200 px-3 py-2 text-[11px] text-red-700">
                            <span className="font-bold">Admin မှတ်ချက်: </span>
                            <span>{order.adminNote}</span>
                          </div>
                        )}

                        {(isActionable || (hasBanIdentifier && (onBanUser || onSendWarning || onDeductWallet))) && (
                          <div className="pt-2 border-t border-[#f3e4c3] flex flex-wrap items-center justify-end gap-2">
                            {hasBanIdentifier && (onBanUser || onSendWarning || onDeductWallet) && (
                              <div className="flex flex-wrap items-center gap-1.5 mr-auto">
                                {onDeductWallet && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleOpenQuickDeductModal({
                                        userId: order.userId,
                                        email: order.userEmail,
                                        phone: order.userPhone,
                                        userName: order.userName,
                                        sourceLabel: order.orderNo,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold hover:bg-emerald-100 cursor-pointer"
                                  >
                                    <MinusCircle className="w-3 h-3" />
                                    <span>Deduct</span>
                                  </button>
                                )}
                                {onSendWarning && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextLevel: UserWarningLevel =
                                        existingWarning?.warningLevel === 1 ? 2 : 1;
                                      setWarnModalLevelInput(nextLevel);
                                      setWarnModalReasonInput(DEFAULT_WARNING_REASON);
                                      setWarnModalCustomMessageInput('');
                                      setWarnModalTarget({
                                        userId: order.userId,
                                        email: order.userEmail,
                                        phone: order.userPhone,
                                        userName: order.userName,
                                        sourceLabel: order.orderNo,
                                      });
                                    }}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                                      existingWarning
                                        ? 'bg-amber-100 border-amber-300 text-amber-900 hover:bg-amber-200/70'
                                        : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                                    }`}
                                  >
                                    <AlertTriangle className="w-3 h-3" />
                                    <span>
                                      {existingWarning
                                        ? `Warn (${getWarningShortBadge(existingWarning.warningLevel)})`
                                        : 'Warn'}
                                    </span>
                                  </button>
                                )}
                                {onBanUser && (
                                  existingBan ? (
                                    <button
                                      type="button"
                                      onClick={() => setActiveTab('banned')}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-100 border border-red-300 text-red-800 text-[11px] font-bold cursor-pointer"
                                      title={`Banned: ${existingBan.reason}`}
                                    >
                                      <Ban className="w-3 h-3" />
                                      <span>Account Banned</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setBanModalReasonInput(DEFAULT_BAN_REASON);
                                        setBanModalTarget({
                                          userId: order.userId,
                                          email: order.userEmail,
                                          phone: order.userPhone,
                                          userName: order.userName,
                                          sourceLabel: order.orderNo,
                                        });
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold hover:bg-red-100 cursor-pointer"
                                    >
                                      <Ban className="w-3 h-3" />
                                      <span>Ban Account</span>
                                    </button>
                                  )
                                )}
                              </div>
                            )}
                            {isActionable && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectReasonInput('');
                                    setRejectTarget({ type: 'order', item: order });
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold hover:bg-red-100 cursor-pointer"
                                >
                                  Reject &amp; Refund
                                </button>
                                {onProcessOrder && order.status === 'စစ်ဆေးဆဲ' && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await onProcessOrder(order.id);
                                        onNotify(
                                          `Order ${order.orderNo} ကို လုပ်ဆောင်နေပါသည် အဖြစ် ပြောင်းလဲပြီးပါပြီ။`,
                                          'info',
                                        );
                                      } catch (err) {
                                        onNotify(
                                          err instanceof Error ? err.message : 'Failed to update order status',
                                          'error',
                                        );
                                      }
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-sky-50 border border-sky-200 text-sky-700 text-[11px] font-bold hover:bg-sky-100 cursor-pointer"
                                  >
                                    Processing
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await onApproveOrder(order.id);
                                      onNotify(
                                        `Order ${order.orderNo} ပြီးစီးပါပြီ။`,
                                        'success',
                                      );
                                    } catch (err) {
                                      onNotify(
                                        err instanceof Error ? err.message : 'Order approval failed',
                                        'error',
                                      );
                                    }
                                  }}
                                  className="px-3.5 py-1.5 rounded-lg bg-[#15803d] text-white text-[11px] font-bold hover:bg-[#166534] cursor-pointer"
                                >
                                  ပြီးစီးပါပြီ (Complete)
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )
            )}

            {/* TAB 3: CATALOG & EXTRA SLOTS */}
            {activeTab === 'catalog' && selectedGame && (
              <div className="space-y-3">
                {/* Game Selector + Add Game Slot */}
                <div className="bg-white border border-[#f3e4c3] rounded-2xl p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#292012]">
                      Select Game (ဂိမ်းရွေးချယ်ရန်)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCreateGameSlot(true)}
                        className="px-2.5 py-1 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-[11px] font-bold text-[#786446] hover:text-[#292012] cursor-pointer"
                      >
                        + Blank Game Slot
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCreateGameSlot(false)}
                        className="px-2.5 py-1 rounded-lg bg-[#fef3c7] text-[11px] font-bold text-[#b45309] hover:bg-[#fde68a] cursor-pointer"
                      >
                        + New Game
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {editableGames.map((g) => {
                      const active = g.id === selectedGame.id;
                      const isDraft = g.enabled === false;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            setSelectedGameId(g.id);
                            setEditingPkgId(null);
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#292012] text-[#fef3c7]'
                              : 'bg-[#fffaf0] text-[#786446] border border-[#f3e4c3] hover:text-[#292012]'
                          }`}
                        >
                          {g.title}
                          {isDraft ? ' (Draft)' : ''}
                        </button>
                      );
                    })}
                  </div>

                  {/* Selected Game Card Summary + Edit Toggle */}
                  <div className="pt-2 border-t border-[#f3e4c3] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] overflow-hidden flex items-center justify-center shrink-0">
                        {selectedGame.image ? (
                          <img
                            src={selectedGame.image}
                            alt={selectedGame.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-base font-bold text-[#d97706]">
                            {selectedGame.iconBadge || '🎮'}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#292012] truncate">
                          {selectedGame.title}
                        </div>
                        <div className="text-[11px] text-[#786446] truncate">
                          {selectedGame.subtitle} · {selectedGame.enabled === false ? 'Hidden Draft' : 'Visible'}
                        </div>
                        {(() => {
                          const cfg = resolveGameInputConfig(selectedGame);
                          const modeOpt = GAME_INPUT_MODE_OPTIONS.find(
                            (o) => o.value === cfg.inputMode,
                          );
                          return (
                            <div className="text-[10px] font-semibold text-[#b45309] truncate mt-0.5">
                              Input: {modeOpt?.shortLabel || cfg.inputMode} · Lookup: {cfg.lookupCode}
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setEditingGameOpen((v) => !v)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#fef3c7] text-[#b45309] text-[11px] font-bold cursor-pointer shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{editingGameOpen ? 'Close' : 'Edit Game'}</span>
                    </button>
                  </div>

                  {/* Game Editor Form */}
                  {editingGameOpen && (
                    <form
                      onSubmit={handleSaveGameDetails}
                      className="pt-2.5 border-t border-[#f3e4c3] space-y-2.5"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Game Title
                          </label>
                          <input
                            type="text"
                            value={gameTitleInput}
                            onChange={(e) => setGameTitleInput(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Subtitle
                          </label>
                          <input
                            type="text"
                            value={gameSubtitleInput}
                            onChange={(e) => setGameSubtitleInput(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Currency Name
                          </label>
                          <input
                            type="text"
                            value={gameCurrencyInput}
                            onChange={(e) => setGameCurrencyInput(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Image URL or Upload
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={gameImageInput}
                              onChange={(e) => setGameImageInput(e.target.value)}
                              placeholder="https://... or upload"
                              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                            />
                            <label className="px-2.5 py-1.5 rounded-lg bg-[#fef3c7] text-[#b45309] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0">
                              <ImagePlus className="w-3.5 h-3.5" />
                              <span>Upload</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) =>
                                  handleImageFileUpload(e.target.files?.[0], (url) =>
                                    setGameImageInput(url),
                                  )
                                }
                              />
                            </label>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Custom Icon / Monogram (if no image)
                          </label>
                          <input
                            type="text"
                            value={gameIconBadgeInput}
                            onChange={(e) => setGameIconBadgeInput(e.target.value)}
                            placeholder="e.g. 🎮 or ML"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                      </div>

                      {/* Required Account Input Format & Player Name Lookup Settings */}
                      <div className="p-2.5 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-[11px] font-bold text-[#292012]">
                            Account Info Input Format &amp; Player Name Lookup
                          </span>
                          <span className="text-[10px] text-[#786446]">
                            Storefront တွင် ပြသမည့် Input ပုံစံကို သတ်မှတ်ပါ
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label
                              htmlFor="admin-game-input-mode"
                              className="block text-[10px] font-bold text-[#786446] mb-1"
                            >
                              Required Account Input Format
                            </label>
                            <select
                              id="admin-game-input-mode"
                              value={gameInputMode}
                              onChange={(e) =>
                                handleChangeGameInputMode(e.target.value as GameInputMode)
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                            >
                              {GAME_INPUT_MODE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <p className="text-[10px] text-[#786446] mt-1">
                              {
                                GAME_INPUT_MODE_OPTIONS.find((o) => o.value === gameInputMode)
                                  ?.hint
                              }
                            </p>
                          </div>

                          <div>
                            <label
                              htmlFor="admin-game-lookup-code"
                              className="block text-[10px] font-bold text-[#786446] mb-1"
                            >
                              Game Lookup Code (Player Name Check)
                            </label>
                            <select
                              id="admin-game-lookup-code"
                              value={gameLookupCode}
                              onChange={(e) =>
                                setGameLookupCode(e.target.value as GameLookupCode)
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                            >
                              {GAME_LOOKUP_CODE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <p className="text-[10px] text-[#786446] mt-1">
                              {
                                GAME_LOOKUP_CODE_OPTIONS.find((o) => o.value === gameLookupCode)
                                  ?.hint
                              }
                            </p>
                          </div>
                        </div>

                        {(gameInputMode === 'id_only' ||
                          gameInputMode === 'id_server' ||
                          gameInputMode === 'username_only') && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                {gameInputMode === 'username_only'
                                  ? 'Username Input Label'
                                  : 'Primary ID Input Label'}
                              </label>
                              <input
                                type="text"
                                value={gameIdLabelInput}
                                onChange={(e) => setGameIdLabelInput(e.target.value)}
                                placeholder={
                                  gameInputMode === 'username_only'
                                    ? 'In-Game Username'
                                    : 'Player ID'
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                {gameInputMode === 'username_only'
                                  ? 'Username Placeholder Text'
                                  : 'Primary ID Placeholder Text'}
                              </label>
                              <input
                                type="text"
                                value={gameIdPlaceholderInput}
                                onChange={(e) => setGameIdPlaceholderInput(e.target.value)}
                                placeholder={
                                  gameInputMode === 'username_only'
                                    ? 'Enter Roblox Username'
                                    : 'Enter Player ID'
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                              />
                            </div>
                          </div>
                        )}

                        {(gameInputMode === 'id_server' || gameInputMode === 'server_only') && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                Server Input Label
                              </label>
                              <input
                                type="text"
                                value={gameServerIdLabelInput}
                                onChange={(e) => setGameServerIdLabelInput(e.target.value)}
                                placeholder="Zone/Server ID"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                Server Placeholder Text
                              </label>
                              <input
                                type="text"
                                value={gameServerIdPlaceholderInput}
                                onChange={(e) => setGameServerIdPlaceholderInput(e.target.value)}
                                placeholder="Zone/Server ID"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <label className="flex items-center gap-2 text-xs font-medium text-[#292012] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={gameEnabledInput}
                            onChange={(e) => setGameEnabledInput(e.target.checked)}
                            className="w-4 h-4 accent-[#d97706]"
                          />
                          <span>Visible on Storefront (Active)</span>
                        </label>

                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-xs font-bold cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Save Game</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Server Toggle + Add Item & Extra Blank Slots Actions */}
                <div className="bg-white border border-[#f3e4c3] rounded-2xl p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="grid grid-cols-2 gap-1 p-1 bg-[#fffaf0] border border-[#f3e4c3] rounded-xl">
                      {(['Global', 'Myanmar'] as ServerRegion[]).map((srv) => (
                        <button
                          key={srv}
                          type="button"
                          onClick={() => {
                            setSelectedServer(srv);
                            setEditingPkgId(null);
                          }}
                          className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                            selectedServer === srv
                              ? 'bg-gradient-to-r from-[#f59e0b] to-[#d97706] text-white'
                              : 'text-[#786446]'
                          }`}
                        >
                          {srv}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onAddBlankPackageSlots(selectedGame.id, selectedServer, 1);
                          onNotify('နေရာလွတ် (Blank Slot) ၁ ခု ထည့်သွင်းပြီးပါပြီ။', 'success');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-[11px] font-bold text-[#786446] hover:text-[#292012] cursor-pointer"
                      >
                        +1 Blank Slot (နေရာလွတ်)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onAddBlankPackageSlots(selectedGame.id, selectedServer, 3);
                          onNotify('Extra Slots ၃ ခု ထည့်သွင်းပြီးပါပြီ။', 'success');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-[11px] font-bold text-[#786446] hover:text-[#292012] cursor-pointer"
                      >
                        +3 Extra Slots
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddItemOpen((v) => !v)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#f59e0b] to-[#d97706] text-white text-[11px] font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add New Item</span>
                      </button>
                    </div>
                  </div>

                  {/* Section Headings Manager */}
                  <div className="pt-2.5 border-t border-[#f3e4c3] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#292012]">
                        Section / Category Headings (ခေါင်းစဉ်အမည်များ)
                      </span>
                      <span className="text-[10px] text-[#786446]">
                        Item များကို မိမိစိတ်ကြိုက် ခေါင်းစဉ်ခွဲ၍ ပြသနိုင်ပါသည်
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {gameSectionHeadings.map((heading) => (
                        <button
                          key={heading}
                          type="button"
                          onClick={() => {
                            setNewItemSectionHeading(heading);
                            setAddItemOpen(true);
                          }}
                          className="px-2 py-1 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-[11px] font-bold text-[#786446] hover:text-[#292012] hover:border-[#d97706] cursor-pointer"
                          title={`Add new item under ${heading}`}
                        >
                          {heading}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={customHeadingInput}
                        onChange={(e) => setCustomHeadingInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddCustomSectionHeading();
                          }
                        }}
                        placeholder="ခေါင်းစဉ်အသစ် (ဥပမာ - 2x Diamond, Big Diamond, Weekly Pass)"
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                      />
                      <button
                        type="button"
                        onClick={handleAddCustomSectionHeading}
                        className="px-3 py-1.5 rounded-lg bg-[#fef3c7] text-[#b45309] text-[11px] font-bold inline-flex items-center gap-1 hover:bg-[#fde68a] cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Heading</span>
                      </button>
                    </div>
                  </div>

                  {/* Add New Item Form */}
                  {addItemOpen && (
                    <form
                      onSubmit={handleAddNewItem}
                      className="p-3 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#292012]">
                          New Game Item ({selectedGame.title} · {selectedServer})
                        </span>
                        <button
                          type="button"
                          onClick={() => setAddItemOpen(false)}
                          className="text-[11px] font-bold text-[#786446] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Item Name
                          </label>
                          <input
                            type="text"
                            value={newItemName}
                            onChange={(e) => setNewItemName(e.target.value)}
                            placeholder="e.g. 500 Diamonds"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Price (MMK)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={newItemPrice}
                            onChange={(e) => setNewItemPrice(e.target.value)}
                            placeholder="e.g. 25000"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] font-mono-num text-xs text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Section Heading (ခေါင်းစဉ်အမည်)
                          </label>
                          <input
                            type="text"
                            value={newItemSectionHeading}
                            onChange={(e) => setNewItemSectionHeading(e.target.value)}
                            placeholder="e.g. Packs, 2x Diamond"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] font-bold text-[#786446] mr-1">
                          Quick Select:
                        </span>
                        {quickSectionHeadings.map((heading) => {
                          const active =
                            newItemSectionHeading.trim().toLowerCase() ===
                            heading.toLowerCase();
                          return (
                            <button
                              key={heading}
                              type="button"
                              onClick={() => setNewItemSectionHeading(heading)}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                                active
                                  ? 'bg-[#292012] text-[#fef3c7]'
                                  : 'bg-white border border-[#e8cfa0] text-[#786446] hover:text-[#292012]'
                              }`}
                            >
                              {heading}
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Delivery / SubLabel
                          </label>
                          <input
                            type="text"
                            value={newItemSubLabel}
                            onChange={(e) => setNewItemSubLabel(e.target.value)}
                            placeholder="Instant Delivery"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Badge Tag (Optional)
                          </label>
                          <input
                            type="text"
                            value={newItemBadge}
                            onChange={(e) => setNewItemBadge(e.target.value)}
                            placeholder="Hot, New, Promo"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Custom Note / Extra Field
                          </label>
                          <input
                            type="text"
                            value={newItemNote}
                            onChange={(e) => setNewItemNote(e.target.value)}
                            placeholder="Extra details..."
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Item Image (URL or Upload)
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={newItemImage}
                              onChange={(e) => setNewItemImage(e.target.value)}
                              placeholder="https://... or upload"
                              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none"
                            />
                            <label className="px-2.5 py-1.5 rounded-lg bg-[#fef3c7] text-[#b45309] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0">
                              <ImagePlus className="w-3.5 h-3.5" />
                              <span>Upload</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) =>
                                  handleImageFileUpload(e.target.files?.[0], (url) =>
                                    setNewItemImage(url),
                                  )
                                }
                              />
                            </label>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Icon / Monogram Badge
                          </label>
                          <input
                            type="text"
                            value={newItemIconBadge}
                            onChange={(e) => setNewItemIconBadge(e.target.value)}
                            placeholder="💎 or WDP"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none"
                          />
                        </div>
                      </div>

                      {(() => {
                        const gameCfg = resolveGameInputConfig(selectedGame);
                        const effectiveMode: GameInputMode =
                          newItemInputMode === 'inherit'
                            ? gameCfg.inputMode
                            : newItemInputMode;
                        const effectiveCfg = resolveGameInputConfig(selectedGame, {
                          inputMode:
                            newItemInputMode === 'inherit' ? undefined : newItemInputMode,
                        });
                        const gameDefaultOption = GAME_INPUT_MODE_OPTIONS.find(
                          (o) => o.value === gameCfg.inputMode,
                        );
                        return (
                          <div className="p-2.5 rounded-xl bg-white border border-[#e8cfa0] space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span className="text-[11px] font-bold text-[#292012]">
                                Customer Input Fields (လိုအပ်သော အချက်အလက်)
                              </span>
                              <span className="text-[10px] text-[#786446]">
                                Order Popup တွင် ပြမည့် အကွက်ပုံစံ
                              </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <div>
                                <label
                                  htmlFor="admin-new-item-input-mode"
                                  className="block text-[10px] font-bold text-[#786446] mb-1"
                                >
                                  Input Mode (ID / Server / Both)
                                </label>
                                <select
                                  id="admin-new-item-input-mode"
                                  value={newItemInputMode}
                                  onChange={(e) =>
                                    setNewItemInputMode(
                                      e.target.value as GameInputMode | 'inherit',
                                    )
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                                >
                                  <option value="inherit">
                                    Game Default ({gameDefaultOption?.shortLabel || gameCfg.inputMode})
                                  </option>
                                  <option value="id_only">
                                    ID Only (Game ID / UID တစ်ခုတည်း)
                                  </option>
                                  <option value="server_only">
                                    Server Only (Server / Zone ID တစ်ခုတည်း)
                                  </option>
                                  <option value="id_server">
                                    ID + Server ID (Game ID နှင့် Server ID နှစ်ကွက်လုံး)
                                  </option>
                                  <option value="username_only">
                                    Username Only (In-Game Username တစ်ခုတည်း)
                                  </option>
                                  <option value="none">
                                    No ID Required (ID မလိုအပ်ပါ)
                                  </option>
                                </select>
                              </div>

                              {effectiveCfg.showPrimaryInput && (
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    {effectiveMode === 'username_only'
                                      ? 'Custom Username Label (Optional)'
                                      : 'Custom ID Label (Optional)'}
                                  </label>
                                  <input
                                    type="text"
                                    value={newItemIdLabel}
                                    onChange={(e) => setNewItemIdLabel(e.target.value)}
                                    placeholder={`Default: ${effectiveCfg.primaryLabel} (e.g. Game Id, Bigo ID)`}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                                  />
                                </div>
                              )}

                              {effectiveCfg.showServerInput && (
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Custom Server Label (Optional)
                                  </label>
                                  <input
                                    type="text"
                                    value={newItemServerIdLabel}
                                    onChange={(e) => setNewItemServerIdLabel(e.target.value)}
                                    placeholder={`Default: ${effectiveCfg.serverLabel} (e.g. Server ID, Zone ID)`}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                                  />
                                </div>
                              )}
                            </div>

                            {effectiveMode === 'none' && (
                              <p className="text-[10px] text-[#786446]">
                                Customer ဘက်တွင် ID / Server အကွက်များ မပြသဘဲ တိုက်ရိုက်ဝယ်ယူနိုင်ပါမည်။
                              </p>
                            )}
                          </div>
                        );
                      })()}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#292012]">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={newItemApplyBothServers}
                              onChange={(e) =>
                                setNewItemApplyBothServers(e.target.checked)
                              }
                              className="w-3.5 h-3.5 accent-[#d97706]"
                            />
                            <span>Add to both Global &amp; Myanmar</span>
                          </label>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={newItemEnabled}
                              onChange={(e) => setNewItemEnabled(e.target.checked)}
                              className="w-3.5 h-3.5 accent-[#d97706]"
                            />
                            <span>Active (Show immediately)</span>
                          </label>
                        </div>

                        <button
                          type="submit"
                          className="px-4 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-xs font-bold cursor-pointer"
                        >
                          Create Item
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Items & Extra Slots List */}
                <div className="space-y-2">
                  {currentServerPackages.length === 0 ? (
                    <div className="bg-white border border-[#f3e4c3] rounded-2xl p-6 text-center text-xs text-[#786446]">
                      {selectedGame.title} ({selectedServer}) တွင် Item မရှိသေးပါ။
                      အပေါ်မှ Add New Item သို့မဟုတ် Blank Slot ထည့်သွင်းနိုင်ပါသည်။
                    </div>
                  ) : (
                    currentServerPackages.map((pkg) => {
                      const isEditing = editingPkgId === pkg.id;
                      const isDraft = pkg.enabled === false;
                      return (
                        <div
                          key={pkg.id}
                          className={`bg-white border rounded-2xl p-3 space-y-2.5 ${
                            isDraft ? 'border-dashed border-[#e8cfa0] bg-[#fffaf0]/60' : 'border-[#f3e4c3]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-[#fffaf0] border border-[#f3e4c3] overflow-hidden flex items-center justify-center shrink-0">
                                {pkg.image ? (
                                  <img
                                    src={pkg.image}
                                    alt={pkg.name}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <span className="text-sm font-bold text-[#d97706]">
                                    {pkg.iconBadge || '💎'}
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs font-bold text-[#292012] truncate">
                                    {pkg.name}
                                  </span>
                                  {isDraft && (
                                    <span className="text-[10px] font-bold text-[#b45309] shrink-0">
                                      (Blank/Draft)
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-[#786446] flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono-num font-bold text-[#d97706]">
                                    {formatMmk(pkg.priceMmk)}
                                  </span>
                                  <span>·</span>
                                  <span>{resolvePackageSectionHeading(pkg)}</span>
                                  {pkg.badgeText && (
                                    <>
                                      <span>·</span>
                                      <span className="font-semibold text-[#b45309]">
                                        {pkg.badgeText}
                                      </span>
                                    </>
                                  )}
                                  {(pkg.inputMode || pkg.idLabel || pkg.serverIdLabel) && (
                                    <>
                                      <span>·</span>
                                      <span className="font-semibold text-[#15803d]">
                                        {GAME_INPUT_MODE_OPTIONS.find(
                                          (o) =>
                                            o.value ===
                                            resolveGameInputConfig(selectedGame, pkg).inputMode,
                                        )?.shortLabel || 'Custom Input'}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  isEditing
                                    ? setEditingPkgId(null)
                                    : startEditPackage(pkg)
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-[#fef3c7] text-[#b45309] text-[11px] font-bold cursor-pointer"
                              >
                                {isEditing ? 'Close' : 'Edit'}
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${pkg.name}`}
                                onClick={() => {
                                  onDeletePackage(selectedGame.id, selectedServer, pkg.id);
                                  onNotify(`${pkg.name} ကို ဖျက်ပြီးပါပြီ။`, 'info');
                                }}
                                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#9c8665] hover:text-red-600 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {isEditing && (
                            <div className="pt-2.5 border-t border-[#f3e4c3] space-y-2.5">
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Item Name
                                  </label>
                                  <input
                                    type="text"
                                    value={pkgNameInput}
                                    onChange={(e) => setPkgNameInput(e.target.value)}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Price (MMK)
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    step="any"
                                    value={pkgPriceInput}
                                    onChange={(e) => setPkgPriceInput(e.target.value)}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Section Heading (ခေါင်းစဉ်အမည်)
                                  </label>
                                  <input
                                    type="text"
                                    value={pkgSectionHeadingInput}
                                    onChange={(e) => setPkgSectionHeadingInput(e.target.value)}
                                    placeholder="e.g. Packs, 2x Diamond"
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                                  />
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-[10px] font-bold text-[#786446] mr-1">
                                  Heading:
                                </span>
                                {quickSectionHeadings.map((heading) => {
                                  const active =
                                    pkgSectionHeadingInput.trim().toLowerCase() ===
                                    heading.toLowerCase();
                                  return (
                                    <button
                                      key={heading}
                                      type="button"
                                      onClick={() => setPkgSectionHeadingInput(heading)}
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                                        active
                                          ? 'bg-[#292012] text-[#fef3c7]'
                                          : 'bg-[#fffaf0] border border-[#e8cfa0] text-[#786446] hover:text-[#292012]'
                                      }`}
                                    >
                                      {heading}
                                    </button>
                                  );
                                })}
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Delivery / SubLabel
                                  </label>
                                  <input
                                    type="text"
                                    value={pkgSubLabelInput}
                                    onChange={(e) => setPkgSubLabelInput(e.target.value)}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Badge Tag
                                  </label>
                                  <input
                                    type="text"
                                    value={pkgBadgeInput}
                                    onChange={(e) => setPkgBadgeInput(e.target.value)}
                                    placeholder="Hot, New, Slot"
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Custom Note / Extra Field
                                  </label>
                                  <input
                                    type="text"
                                    value={pkgNoteInput}
                                    onChange={(e) => setPkgNoteInput(e.target.value)}
                                    placeholder="Optional extra note"
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none"
                                  />
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Image (URL or Upload)
                                  </label>
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={pkgImageInput}
                                      onChange={(e) => setPkgImageInput(e.target.value)}
                                      placeholder="https://... or upload"
                                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none"
                                    />
                                    <label className="px-2.5 py-1.5 rounded-lg bg-[#fef3c7] text-[#b45309] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0">
                                      <ImagePlus className="w-3.5 h-3.5" />
                                      <span>Upload</span>
                                      <input
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        onChange={(e) =>
                                          handleImageFileUpload(e.target.files?.[0], (url) =>
                                            setPkgImageInput(url),
                                          )
                                        }
                                      />
                                    </label>
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Icon / Monogram Badge
                                  </label>
                                  <input
                                    type="text"
                                    value={pkgIconBadgeInput}
                                    onChange={(e) => setPkgIconBadgeInput(e.target.value)}
                                    placeholder="💎 or WDP"
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none"
                                  />
                                </div>
                              </div>

                              {(() => {
                                const gameCfg = resolveGameInputConfig(selectedGame);
                                const effectiveMode: GameInputMode =
                                  pkgInputMode === 'inherit'
                                    ? gameCfg.inputMode
                                    : pkgInputMode;
                                const effectiveCfg = resolveGameInputConfig(selectedGame, {
                                  inputMode:
                                    pkgInputMode === 'inherit' ? undefined : pkgInputMode,
                                });
                                const gameDefaultOption = GAME_INPUT_MODE_OPTIONS.find(
                                  (o) => o.value === gameCfg.inputMode,
                                );
                                return (
                                  <div className="p-2.5 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] space-y-2">
                                    <div className="flex flex-wrap items-center justify-between gap-1">
                                      <span className="text-[11px] font-bold text-[#292012]">
                                        Customer Input Fields (လိုအပ်သော အချက်အလက်)
                                      </span>
                                      <span className="text-[10px] text-[#786446]">
                                        Order Popup တွင် ပြမည့် အကွက်ပုံစံ
                                      </span>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                      <div>
                                        <label
                                          htmlFor={`admin-edit-item-input-mode-${pkg.id}`}
                                          className="block text-[10px] font-bold text-[#786446] mb-1"
                                        >
                                          Input Mode (ID / Server / Both)
                                        </label>
                                        <select
                                          id={`admin-edit-item-input-mode-${pkg.id}`}
                                          value={pkgInputMode}
                                          onChange={(e) =>
                                            setPkgInputMode(
                                              e.target.value as GameInputMode | 'inherit',
                                            )
                                          }
                                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                                        >
                                          <option value="inherit">
                                            Game Default ({gameDefaultOption?.shortLabel || gameCfg.inputMode})
                                          </option>
                                          <option value="id_only">
                                            ID Only (Game ID / UID တစ်ခုတည်း)
                                          </option>
                                          <option value="server_only">
                                            Server Only (Server / Zone ID တစ်ခုတည်း)
                                          </option>
                                          <option value="id_server">
                                            ID + Server ID (Game ID နှင့် Server ID နှစ်ကွက်လုံး)
                                          </option>
                                          <option value="username_only">
                                            Username Only (In-Game Username တစ်ခုတည်း)
                                          </option>
                                          <option value="none">
                                            No ID Required (ID မလိုအပ်ပါ)
                                          </option>
                                        </select>
                                      </div>

                                      {effectiveCfg.showPrimaryInput && (
                                        <div>
                                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                            {effectiveMode === 'username_only'
                                              ? 'Custom Username Label (Optional)'
                                              : 'Custom ID Label (Optional)'}
                                          </label>
                                          <input
                                            type="text"
                                            value={pkgIdLabelInput}
                                            onChange={(e) => setPkgIdLabelInput(e.target.value)}
                                            placeholder={`Default: ${effectiveCfg.primaryLabel} (e.g. Game Id, Bigo ID)`}
                                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                                          />
                                        </div>
                                      )}

                                      {effectiveCfg.showServerInput && (
                                        <div>
                                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                            Custom Server Label (Optional)
                                          </label>
                                          <input
                                            type="text"
                                            value={pkgServerIdLabelInput}
                                            onChange={(e) =>
                                              setPkgServerIdLabelInput(e.target.value)
                                            }
                                            placeholder={`Default: ${effectiveCfg.serverLabel} (e.g. Server ID, Zone ID)`}
                                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                                          />
                                        </div>
                                      )}
                                    </div>

                                    {effectiveMode === 'none' && (
                                      <p className="text-[10px] text-[#786446]">
                                        Customer ဘက်တွင် ID / Server အကွက်များ မပြသဘဲ တိုက်ရိုက်ဝယ်ယူနိုင်ပါမည်။
                                      </p>
                                    )}
                                  </div>
                                );
                              })()}

                              <div className="flex items-center justify-between gap-2 pt-1">
                                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#292012] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={pkgEnabledInput}
                                    onChange={(e) => setPkgEnabledInput(e.target.checked)}
                                    className="w-4 h-4 accent-[#d97706]"
                                  />
                                  <span>Visible to Customers (Active)</span>
                                </label>

                                <button
                                  type="button"
                                  onClick={() => handleSavePackageEdit(pkg.id)}
                                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-xs font-bold cursor-pointer"
                                >
                                  <Save className="w-3.5 h-3.5" />
                                  <span>Save Item</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* TAB 8B: CUSTOMER WALLETS & ACCOUNT MANAGEMENT */}
            {activeTab === 'wallets' && (() => {
              const query = walletSearchInput.trim().toLowerCase();
              const normalizedPhoneQuery = normalizePhone(walletSearchInput.trim());
              const filteredWallets = safeCustomerWallets.filter((w) => {
                if (!query) return true;
                if (w.userName?.toLowerCase().includes(query)) return true;
                if (w.userEmail?.toLowerCase().includes(query)) return true;
                if (w.userId?.toLowerCase().includes(query)) return true;
                if (w.userPhone?.toLowerCase().includes(query)) return true;
                if (
                  normalizedPhoneQuery &&
                  normalizePhone(w.userPhone || '').includes(normalizedPhoneQuery)
                ) {
                  return true;
                }
                return false;
              });
              const isAddMode = walletActionMode === 'add';
              const parsedAddAmount = Math.max(
                0,
                Math.round(Number(addWalletAmountInput.replace(/,/g, '').trim()) || 0),
              );
              const parsedDeductAmount = Math.max(
                0,
                Math.round(Number(deductAmountInput.replace(/,/g, '').trim()) || 0),
              );
              const previewAfterAction = matchedFormWallet
                ? isAddMode
                  ? matchedFormWallet.walletBalance + parsedAddAmount
                  : Math.max(0, matchedFormWallet.walletBalance - parsedDeductAmount)
                : null;
              const hasFormIdentifier = Boolean(
                deductEmailInput.trim() || deductPhoneInput.trim() || deductUserIdInput.trim(),
              );

              return (
                <div className="space-y-3.5">
                  <form
                    onSubmit={isAddMode ? handleSubmitAddWalletForm : handleSubmitDeductForm}
                    className={`bg-white border rounded-2xl p-4 space-y-3 ${
                      isAddMode ? 'border-emerald-300' : 'border-amber-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                            isAddMode
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : 'bg-amber-50 border-amber-200 text-amber-700'
                          }`}
                        >
                          {isAddMode ? (
                            <PlusCircle className="w-4 h-4" />
                          ) : (
                            <MinusCircle className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-xs font-extrabold text-[#292012]">
                            {isAddMode
                              ? 'Admin Manual Add Balance (ငွေပေါင်းထည့်ရန်)'
                              : 'Customer Wallet ငွေပြန်နှုတ်ရန် (Silent Deduction)'}
                          </h3>
                          <p className="text-[11px] text-[#786446]">
                            {isAddMode
                              ? 'Customer Account (Phone / User ID / Email) ကို ရှာပြီး Wallet Balance ထဲသို့ ငွေတိုက်ရိုက် ပေါင်းထည့်ပေးပါမည်။ Recharge History တွင် "Admin Added" ဟု မှတ်တမ်းတင်ပေးပါမည်။'
                              : 'Customer ၏ users_activity Wallet လက်ကျန်ငွေမှ သတ်မှတ် MMK ပမာဏကို တိတ်တဆိတ် နှုတ်ယူပါမည် (0 အောက် မကျပါ · Alert မပေါ်ပါ)။'}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] shrink-0">
                        <button
                          type="button"
                          onClick={() => setWalletActionMode('add')}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                            isAddMode
                              ? 'bg-emerald-600 text-white shadow-xs'
                              : 'text-[#786446] hover:text-[#292012]'
                          }`}
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          <span>Add Balance</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setWalletActionMode('deduct')}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                            !isAddMode
                              ? 'bg-amber-600 text-white shadow-xs'
                              : 'text-[#786446] hover:text-[#292012]'
                          }`}
                        >
                          <MinusCircle className="w-3.5 h-3.5" />
                          <span>Deduct</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-[#786446] mb-1">
                          Phone Number
                        </label>
                        <input
                          type="text"
                          value={deductPhoneInput}
                          onChange={(e) => setDeductPhoneInput(e.target.value)}
                          placeholder="09xxxxxxxxx"
                          className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs text-[#292012] outline-none focus:border-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#786446] mb-1">
                          User ID
                        </label>
                        <input
                          type="text"
                          value={deductUserIdInput}
                          onChange={(e) => setDeductUserIdInput(e.target.value)}
                          placeholder="usr_09xxxxxxxxx or UID"
                          className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs text-[#292012] outline-none focus:border-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#786446] mb-1">
                          Email
                        </label>
                        <input
                          type="email"
                          value={deductEmailInput}
                          onChange={(e) => setDeductEmailInput(e.target.value)}
                          placeholder="customer@example.com"
                          className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#786446] mb-1">
                          Customer Name (Optional)
                        </label>
                        <input
                          type="text"
                          value={deductUserNameInput}
                          onChange={(e) => setDeductUserNameInput(e.target.value)}
                          placeholder="Customer display name"
                          className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    {matchedFormWallet && (
                      <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="min-w-0">
                          <div className="font-bold text-emerald-950 truncate">
                            Matched: {matchedFormWallet.userName || matchedFormWallet.userId}
                          </div>
                          <div className="font-mono-num text-[10px] text-emerald-800 truncate">
                            {[
                              matchedFormWallet.userPhone,
                              matchedFormWallet.userEmail,
                              matchedFormWallet.userId,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </div>
                        <div className="text-right font-mono-num">
                          <div className="font-extrabold text-emerald-900">
                            Current: {formatMmk(matchedFormWallet.walletBalance)}
                          </div>
                          {((isAddMode && parsedAddAmount > 0) ||
                            (!isAddMode && parsedDeductAmount > 0)) &&
                            previewAfterAction !== null && (
                              <div className="text-[10px] font-bold text-emerald-700">
                                {isAddMode ? 'After Add:' : 'After Deduct:'}{' '}
                                {formatMmk(previewAfterAction)}
                              </div>
                            )}
                        </div>
                      </div>
                    )}

                    {isAddMode ? (
                      <>
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-bold text-[#786446]">
                            Quick Add Amounts (MMK)
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {QUICK_ADD_AMOUNTS.map((amt) => (
                              <button
                                key={amt}
                                type="button"
                                onClick={() => setAddWalletAmountInput(String(amt))}
                                className={`px-3 py-1.5 rounded-lg font-mono-num text-[11px] font-bold border transition-colors cursor-pointer ${
                                  parsedAddAmount === amt
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : 'bg-[#fffaf0] text-[#292012] border-[#e8cfa0] hover:border-emerald-400'
                                }`}
                              >
                                +{formatMmk(amt)}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-bold text-[#786446] mb-1">
                              Add Amount (MMK)
                            </label>
                            <input
                              type="number"
                              min={1}
                              step="any"
                              value={addWalletAmountInput}
                              onChange={(e) => setAddWalletAmountInput(e.target.value)}
                              placeholder="5000, 10000, or custom amount"
                              className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-[#786446] mb-1">
                              Note (Optional — History တွင် ဖော်ပြမည်)
                            </label>
                            <input
                              type="text"
                              value={addWalletNoteInput}
                              onChange={(e) => setAddWalletNoteInput(e.target.value)}
                              placeholder="e.g. Manual Top-up / Bonus"
                              className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-emerald-500"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="submit"
                            disabled={isSubmittingAddWallet || !onAddWallet}
                            className="flex-1 min-w-[180px] h-11 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-emerald-700 cursor-pointer disabled:opacity-60"
                          >
                            <PlusCircle className="w-4 h-4" />
                            <span>
                              {isSubmittingAddWallet
                                ? 'Adding...'
                                : parsedAddAmount > 0
                                  ? `Add ${formatMmk(parsedAddAmount)} (Admin Added)`
                                  : 'Add Balance (Admin Added)'}
                            </span>
                          </button>

                          {onDeleteUserAccount && hasFormIdentifier && (() => {
                            const formGuard = isAccountSelfOrAdmin({
                              userId: matchedFormWallet?.userId || deductUserIdInput.trim() || undefined,
                              email: matchedFormWallet?.userEmail || deductEmailInput.trim() || undefined,
                              phone: matchedFormWallet?.userPhone || deductPhoneInput.trim() || undefined,
                              isProtectedAdmin: matchedFormWallet?.isProtectedAdmin,
                            });
                            return (
                              <button
                                type="button"
                                disabled={formGuard.protected}
                                title={formGuard.reason || 'Delete account permanently'}
                                onClick={() =>
                                  handleOpenDeleteAccountModal({
                                    userId: matchedFormWallet?.userId || deductUserIdInput.trim() || undefined,
                                    email: matchedFormWallet?.userEmail || deductEmailInput.trim() || undefined,
                                    phone: matchedFormWallet?.userPhone || deductPhoneInput.trim() || undefined,
                                    userName: matchedFormWallet?.userName || deductUserNameInput.trim() || undefined,
                                    isProtectedAdmin: matchedFormWallet?.isProtectedAdmin,
                                    sourceLabel:
                                      matchedFormWallet?.userName ||
                                      matchedFormWallet?.userPhone ||
                                      deductPhoneInput.trim() ||
                                      deductEmailInput.trim() ||
                                      deductUserIdInput.trim(),
                                  })
                                }
                                className="h-11 px-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-red-100 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                              >
                                <Trash2 className="w-4 h-4" />
                                <span>
                                  {formGuard.protected ? 'Protected' : 'Delete account permanently'}
                                </span>
                              </button>
                            );
                          })()}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-bold text-[#786446]">
                            Quick Deduct Amounts (MMK)
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {QUICK_DEDUCT_AMOUNTS.map((amt) => (
                              <button
                                key={amt}
                                type="button"
                                onClick={() => setDeductAmountInput(String(amt))}
                                className={`px-3 py-1.5 rounded-lg font-mono-num text-[11px] font-bold border transition-colors cursor-pointer ${
                                  parsedDeductAmount === amt
                                    ? 'bg-amber-600 text-white border-amber-600'
                                    : 'bg-[#fffaf0] text-[#292012] border-[#e8cfa0] hover:border-amber-400'
                                }`}
                              >
                                -{formatMmk(amt)}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-[#786446] mb-1">
                            Custom Deduct Amount (MMK)
                          </label>
                          <input
                            type="number"
                            min={1}
                            step="any"
                            value={deductAmountInput}
                            onChange={(e) => setDeductAmountInput(e.target.value)}
                            placeholder="500, 1000, or custom amount"
                            className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-amber-500"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={isSubmittingDeduct || !onDeductWallet}
                          className="w-full h-11 rounded-xl bg-amber-600 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-amber-700 cursor-pointer disabled:opacity-60"
                        >
                          <MinusCircle className="w-4 h-4" />
                          <span>
                            {isSubmittingDeduct
                              ? 'Deducting...'
                              : parsedDeductAmount > 0
                                ? `Deduct ${formatMmk(parsedDeductAmount)} (Silent)`
                                : 'Deduct Wallet Balance (Silent)'}
                          </span>
                        </button>
                      </>
                    )}
                  </form>

                  {/* Customer Wallets & Accounts List */}
                  <div className="bg-white border border-[#f3e4c3] rounded-2xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold text-[#292012]">
                          Customer Accounts &amp; Wallets ({filteredWallets.length})
                        </h4>
                        <p className="text-[10px] text-[#786446] font-mono-num">
                          Phone Number သို့မဟုတ် User ID ဖြင့် ရှာပြီး Add Balance / Deduct / Delete Account ပြုလုပ်နိုင်ပါသည်
                        </p>
                      </div>
                      <input
                        type="text"
                        value={walletSearchInput}
                        onChange={(e) => setWalletSearchInput(e.target.value)}
                        placeholder="Search phone, UID, email, name..."
                        className="w-full sm:w-56 px-3 py-1.5 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] text-[11px] text-[#292012] outline-none focus:border-emerald-500"
                      />
                    </div>

                    {filteredWallets.length === 0 ? (
                      <div className="rounded-xl bg-[#fffaf0] border border-[#f3e4c3] p-5 text-center text-xs text-[#786446]">
                        {safeCustomerWallets.length === 0
                          ? 'Customer Wallet မှတ်တမ်း မရှိသေးပါ။'
                          : 'ရှာဖွေမှုနှင့် ကိုက်ညီသော Customer မရှိပါ။'}
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
                        {filteredWallets.map((wallet) => {
                          const displayLabel =
                            wallet.userName || wallet.userPhone || wallet.userEmail || wallet.userId;
                          return (
                            <div
                              key={wallet.userId}
                              className="rounded-xl bg-[#fffaf0] border border-[#f3e4c3] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-bold text-[#292012]">
                                    {wallet.userName || 'Customer'}
                                  </span>
                                  {wallet.userPhone && (
                                    <span className="font-mono-num text-[11px] font-bold text-[#786446]">
                                      {wallet.userPhone}
                                    </span>
                                  )}
                                  {wallet.userEmail && (
                                    <span className="font-mono-num text-[11px] text-[#786446]">
                                      {wallet.userEmail}
                                    </span>
                                  )}
                                </div>
                                <div className="font-mono-num text-[10px] text-[#9c8665] truncate">
                                  UID: {wallet.userId}
                                  {wallet.lastLoginAt ? ` · Last active: ${wallet.lastLoginAt}` : ''}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-1.5 shrink-0">
                                <span className="font-mono-num text-xs font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                                  {formatMmk(wallet.walletBalance)}
                                </span>
                                {onAddWallet && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDeductUserIdInput(wallet.userId || '');
                                      setDeductEmailInput(wallet.userEmail || '');
                                      setDeductPhoneInput(wallet.userPhone || '');
                                      setDeductUserNameInput(wallet.userName || '');
                                      handleOpenQuickAddModal({
                                        userId: wallet.userId,
                                        email: wallet.userEmail,
                                        phone: wallet.userPhone,
                                        userName: wallet.userName,
                                        sourceLabel: displayLabel,
                                      });
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 cursor-pointer"
                                  >
                                    <PlusCircle className="w-3 h-3" />
                                    <span>Add Balance</span>
                                  </button>
                                )}
                                {onDeductWallet && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDeductUserIdInput(wallet.userId || '');
                                      setDeductEmailInput(wallet.userEmail || '');
                                      setDeductPhoneInput(wallet.userPhone || '');
                                      setDeductUserNameInput(wallet.userName || '');
                                      handleOpenQuickDeductModal({
                                        userId: wallet.userId,
                                        email: wallet.userEmail,
                                        phone: wallet.userPhone,
                                        userName: wallet.userName,
                                        sourceLabel: displayLabel,
                                      });
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold hover:bg-amber-100 cursor-pointer"
                                  >
                                    <MinusCircle className="w-3 h-3" />
                                    <span>Deduct</span>
                                  </button>
                                )}
                                {onDeleteUserAccount && (() => {
                                  const rowGuard = isAccountSelfOrAdmin({
                                    userId: wallet.userId,
                                    email: wallet.userEmail,
                                    phone: wallet.userPhone,
                                    isProtectedAdmin: wallet.isProtectedAdmin,
                                  });
                                  return rowGuard.protected ? (
                                    <span
                                      title={rowGuard.reason || 'Protected account'}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-bold"
                                    >
                                      <ShieldCheck className="w-3 h-3" />
                                      <span>{wallet.isProtectedAdmin ? 'Admin' : 'You'}</span>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleOpenDeleteAccountModal({
                                          userId: wallet.userId,
                                          email: wallet.userEmail,
                                          phone: wallet.userPhone,
                                          userName: wallet.userName,
                                          isProtectedAdmin: wallet.isProtectedAdmin,
                                          sourceLabel: displayLabel,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold hover:bg-red-100 cursor-pointer"
                                      title="Delete account permanently"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      <span>Delete account permanently</span>
                                    </button>
                                  );
                                })()}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* TAB 4: PAYMENT CHANNELS MANAGER */}
            {activeTab === 'payments' && (
              <div className="space-y-3">
                <div className="bg-white border border-[#f3e4c3] rounded-2xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold text-[#292012]">
                        Payment Methods (ငွေပေးချေမှု နည်းလမ်းများ)
                      </h3>
                      <p className="text-[11px] text-[#786446] mt-0.5">
                        KBZ Pay, WAVEPAY, AYA Bank အပါအဝင် မည်သည့် Payment ကိုမဆို ပြင်ဆင်/ဖျက်သိမ်း/အသစ်ထည့်နိုင်ပါသည်။
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeletePayId(null);
                          setEditingPayId(null);
                          onRestoreDefaultPaymentAccounts();
                          onNotify('Default Payment Methods များကို ပြန်လည်ထည့်သွင်းပြီးပါပြီ။', 'info');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-[#786446] hover:text-[#292012] text-[11px] font-bold cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Restore Defaults</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddPayOpen((v) => !v)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#f59e0b] to-[#d97706] text-white text-[11px] font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{addPayOpen ? 'Close Form' : 'Add Payment Method'}</span>
                      </button>
                    </div>
                  </div>

                  {/* + Add Payment Method Form */}
                  {addPayOpen && (
                    <form
                      onSubmit={handleAddPayment}
                      className="p-3 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#292012]">
                          + Add Payment Method (ပေးအသစ်ထည့်ရန်)
                        </span>
                        <button
                          type="button"
                          onClick={() => setAddPayOpen(false)}
                          className="text-[11px] font-bold text-[#786446] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Payment Method Name
                          </label>
                          <input
                            type="text"
                            value={newPayProvider}
                            onChange={(e) => setNewPayProvider(e.target.value)}
                            placeholder="e.g. CB Pay, UAB Pay, Citizens"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Short Tag / Badge Text
                          </label>
                          <input
                            type="text"
                            value={newPayShortCode}
                            onChange={(e) => setNewPayShortCode(e.target.value)}
                            placeholder="e.g. CBP, UAB (Optional)"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Account / Phone Number (ဖုန်း/အကောင့်နံပါတ်)
                          </label>
                          <input
                            type="text"
                            value={newPayNumber}
                            onChange={(e) => setNewPayNumber(e.target.value)}
                            placeholder="e.g. 09xxxxxxxxx"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Account Holder Name (ငွေလွှဲနာမည်)
                          </label>
                          <input
                            type="text"
                            value={newPayHolder}
                            onChange={(e) => setNewPayHolder(e.target.value)}
                            placeholder="e.g. Ma Thandar Myo"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-[#786446] mb-1">
                          Payment Logo Image (Optional · URL or Upload)
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="w-10 h-10 rounded-lg border border-[#e8cfa0] bg-white flex items-center justify-center overflow-hidden shrink-0">
                            {newPayLogoUrl.trim() ? (
                              <img
                                src={newPayLogoUrl.trim()}
                                alt="New payment logo preview"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-contain rounded-lg"
                              />
                            ) : (
                              <span className="text-[10px] font-extrabold text-[#786446]">
                                {(newPayShortCode || newPayProvider || 'PAY').slice(0, 4)}
                              </span>
                            )}
                          </div>
                          <input
                            type="text"
                            value={newPayLogoUrl}
                            onChange={(e) => setNewPayLogoUrl(e.target.value)}
                            placeholder="https://... or upload logo"
                            className="flex-1 min-w-[150px] px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                          />
                          <label className="px-2.5 py-1.5 rounded-lg bg-[#fef3c7] border border-[#e8cfa0] text-[#b45309] hover:brightness-95 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0">
                            <ImagePlus className="w-3.5 h-3.5" />
                            <span>{isUploadingNewPayLogo ? 'Uploading...' : 'Upload Logo'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={isUploadingNewPayLogo}
                              className="hidden"
                              onChange={(e) => {
                                void handlePaymentLogoUpload('new', e.target.files?.[0]);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          {newPayLogoUrl.trim() && (
                            <button
                              type="button"
                              onClick={() => setNewPayLogoUrl('')}
                              className="px-2 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold cursor-pointer shrink-0"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>

                      <div>
                        <span className="block text-[10px] font-bold text-[#786446] mb-1.5">
                          Badge Theme Color
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {PAYMENT_THEME_PRESETS.map((preset) => {
                            const selected = newPayThemeId === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => setNewPayThemeId(preset.id)}
                                className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-all ${preset.brandBg} ${preset.brandText} ${
                                  selected
                                    ? 'ring-2 ring-[#d97706] ring-offset-1'
                                    : 'opacity-80 hover:opacity-100'
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-[#786446] mb-1">
                          Transfer Instructions / Guide (Optional · 1 step per line)
                        </label>
                        <textarea
                          rows={3}
                          value={newPayGuide}
                          onChange={(e) => setNewPayGuide(e.target.value)}
                          placeholder={'App ကိုဖွင့်ပြီး Transfer နှိပ်ပါ\nအကောင့်နံပါတ်သို့ ငွေလွှဲပြီး Screenshot တင်ပါ'}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706] resize-none"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#292012] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newPayEnabled}
                            onChange={(e) => setNewPayEnabled(e.target.checked)}
                            className="w-4 h-4 accent-[#d97706]"
                          />
                          <span>Active (Show on Recharge)</span>
                        </label>
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-xs font-bold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Save Method</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Payment Accounts List */}
                <div className="space-y-2">
                  {safePaymentAccounts.length === 0 ? (
                    <div className="bg-white border border-dashed border-[#e8cfa0] rounded-2xl p-6 text-center space-y-2.5">
                      <p className="text-xs font-bold text-[#292012]">
                        Payment Method အားလုံး ဖျက်ထားပါသည်။
                      </p>
                      <p className="text-[11px] text-[#786446]">
                        ပေးအသစ်ထည့်သွင်းနိုင်သလို Restore Defaults ဖြင့် မူလ KBZ Pay / WAVEPAY / AYA Bank ကို ပြန်ထည့်နိုင်ပါသည်။
                      </p>
                    </div>
                  ) : (
                    safePaymentAccounts.map((acc) => {
                      const isEditing = editingPayId === acc.id;
                      const isConfirmingDelete = confirmDeletePayId === acc.id;
                      const isEnabled = acc.enabled !== false;
                      return (
                        <div
                          key={acc.id}
                          className={`bg-white border rounded-2xl p-3 space-y-2.5 ${
                            isEnabled
                              ? 'border-[#f3e4c3]'
                              : 'border-dashed border-[#e8cfa0] bg-[#fffaf0]/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {acc.logoUrl && !failedAdminPayLogoIds[acc.id] ? (
                                <div className="w-9 h-9 rounded-lg border border-[#e8cfa0] bg-white p-0.5 flex items-center justify-center overflow-hidden shrink-0">
                                  <img
                                    src={acc.logoUrl}
                                    alt={`${acc.provider} logo`}
                                    referrerPolicy="no-referrer"
                                    onError={() =>
                                      setFailedAdminPayLogoIds((prev) => ({
                                        ...prev,
                                        [acc.id]: true,
                                      }))
                                    }
                                    className="w-full h-full object-contain rounded-md"
                                  />
                                </div>
                              ) : (
                                <span
                                  className={`px-2 py-1 rounded-lg border text-[10px] font-extrabold shrink-0 ${acc.brandBg} ${acc.brandText}`}
                                >
                                  {acc.shortCode}
                                </span>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs font-bold text-[#292012] truncate">
                                    {acc.provider} · {acc.accountName}
                                  </span>
                                  {!isEnabled && (
                                    <span className="text-[10px] font-bold text-red-600 shrink-0">
                                      (Disabled)
                                    </span>
                                  )}
                                  {acc.isCustom && (
                                    <span className="text-[10px] font-bold text-[#b45309] shrink-0">
                                      (Custom)
                                    </span>
                                  )}
                                </div>
                                <div className="font-mono-num text-xs font-bold text-[#d97706]">
                                  {acc.accountNumber}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdatePaymentAccount(acc.id, {
                                    enabled: !isEnabled,
                                  });
                                  onNotify(
                                    `${acc.provider} ကို ${!isEnabled ? 'ဖွင့်' : 'ပိတ်'}လိုက်ပါပြီ။`,
                                    'info',
                                  );
                                }}
                                className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                                  isEnabled
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                    : 'bg-[#fffaf0] border-[#e8cfa0] text-[#786446]'
                                }`}
                              >
                                {isEnabled ? 'Active' : 'Hidden'}
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeletePayId(null);
                                  if (isEditing) {
                                    setEditingPayId(null);
                                  } else {
                                    startEditPayment(acc);
                                  }
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-[#fef3c7] text-[#b45309] text-[11px] font-bold cursor-pointer"
                              >
                                {isEditing ? 'Close' : 'Edit'}
                              </button>

                              <button
                                type="button"
                                aria-label={`Delete ${acc.provider}`}
                                onClick={() =>
                                  setConfirmDeletePayId(isConfirmingDelete ? null : acc.id)
                                }
                                className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer ${
                                  isConfirmingDelete
                                    ? 'bg-red-600 text-white'
                                    : 'text-[#9c8665] hover:text-red-600 hover:bg-red-50'
                                }`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* In-App Delete Confirmation Dialog */}
                          {isConfirmingDelete && (
                            <div
                              role="alertdialog"
                              aria-label={`Confirm deleting ${acc.provider}`}
                              className="p-2.5 rounded-xl bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-2"
                            >
                              <span className="text-[11px] font-bold text-red-800">
                                Delete {acc.provider} ({acc.accountNumber})? Customer Recharge စာမျက်နှာမှ ဖယ်ရှားပါမည်။
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeletePayId(null)}
                                  className="px-2.5 py-1 rounded-lg bg-white border border-red-200 text-[11px] font-bold text-[#292012] cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (editingPayId === acc.id) setEditingPayId(null);
                                    setConfirmDeletePayId(null);
                                    onDeletePaymentAccount(acc.id);
                                    onNotify(`${acc.provider} ကို ဖျက်ပြီးပါပြီ။`, 'info');
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold hover:bg-red-700 cursor-pointer"
                                >
                                  Confirm Delete
                                </button>
                              </div>
                            </div>
                          )}

                          {isEditing && (
                            <div className="pt-2.5 border-t border-[#f3e4c3] space-y-2.5">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Payment Name
                                  </label>
                                  <input
                                    type="text"
                                    value={editPayProvider}
                                    onChange={(e) => setEditPayProvider(e.target.value)}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Short Tag / Badge
                                  </label>
                                  <input
                                    type="text"
                                    value={editPayShortCode}
                                    onChange={(e) => setEditPayShortCode(e.target.value)}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                                  />
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Account / Phone Number (ဖုန်း/အကောင့်နံပါတ်)
                                  </label>
                                  <input
                                    type="text"
                                    value={editPayNumber}
                                    onChange={(e) => setEditPayNumber(e.target.value)}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Account Holder Name (ငွေလွှဲနာမည်)
                                  </label>
                                  <input
                                    type="text"
                                    value={editPayHolder}
                                    onChange={(e) => setEditPayHolder(e.target.value)}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                                  />
                                </div>
                              </div>

                              <div>
                                <span className="block text-[10px] font-bold text-[#786446] mb-1.5">
                                  Badge Theme Color
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {PAYMENT_THEME_PRESETS.map((preset) => {
                                    const selected = editPayThemeId === preset.id;
                                    return (
                                      <button
                                        key={preset.id}
                                        type="button"
                                        onClick={() => setEditPayThemeId(preset.id)}
                                        className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-all ${preset.brandBg} ${preset.brandText} ${
                                          selected
                                            ? 'ring-2 ring-[#d97706] ring-offset-1'
                                            : 'opacity-80 hover:opacity-100'
                                        }`}
                                      >
                                        {preset.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                  Payment Logo Image (Optional · URL or Upload)
                                </label>
                                <div className="flex flex-wrap items-center gap-2">
                                  <div className="w-10 h-10 rounded-lg border border-[#e8cfa0] bg-white flex items-center justify-center overflow-hidden shrink-0">
                                    {editPayLogoUrl.trim() ? (
                                      <img
                                        src={editPayLogoUrl.trim()}
                                        alt={`${editPayProvider || acc.provider} logo`}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-contain rounded-lg"
                                      />
                                    ) : (
                                      <span className="text-[10px] font-extrabold text-[#786446]">
                                        {(editPayShortCode || acc.shortCode || 'PAY').slice(0, 4)}
                                      </span>
                                    )}
                                  </div>
                                  <input
                                    type="text"
                                    value={editPayLogoUrl}
                                    onChange={(e) => setEditPayLogoUrl(e.target.value)}
                                    placeholder="https://... or upload logo"
                                    className="flex-1 min-w-[150px] px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                                  />
                                  <label className="px-2.5 py-1.5 rounded-lg bg-[#fef3c7] border border-[#e8cfa0] text-[#b45309] hover:brightness-95 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0">
                                    <ImagePlus className="w-3.5 h-3.5" />
                                    <span>{isUploadingEditPayLogo ? 'Uploading...' : 'Upload Logo'}</span>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      disabled={isUploadingEditPayLogo}
                                      className="hidden"
                                      onChange={(e) => {
                                        void handlePaymentLogoUpload('edit', e.target.files?.[0]);
                                        e.target.value = '';
                                      }}
                                    />
                                  </label>
                                  {editPayLogoUrl.trim() && (
                                    <button
                                      type="button"
                                      onClick={() => setEditPayLogoUrl('')}
                                      className="px-2 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold cursor-pointer shrink-0"
                                    >
                                      Remove Logo
                                    </button>
                                  )}
                                </div>
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                  Transfer Guide Text (1 step per line)
                                </label>
                                <textarea
                                  rows={3}
                                  value={editPayGuide}
                                  onChange={(e) => setEditPayGuide(e.target.value)}
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706] resize-none"
                                />
                              </div>

                              <div className="flex items-center justify-between gap-2 pt-1">
                                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#292012] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={editPayEnabled}
                                    onChange={(e) => setEditPayEnabled(e.target.checked)}
                                    className="w-4 h-4 accent-[#d97706]"
                                  />
                                  <span>Visible on Recharge Screen</span>
                                </label>

                                <button
                                  type="button"
                                  onClick={() => handleSavePaymentEdit(acc.id)}
                                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-xs font-bold cursor-pointer"
                                >
                                  <Save className="w-3.5 h-3.5" />
                                  <span>Save Payment</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* TAB 5: PROMOTIONS BANNER MANAGER */}
            {activeTab === 'promos' && (
              <div className="space-y-3">
                <div className="bg-white border border-[#f3e4c3] rounded-2xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold text-[#292012]">
                        Promotions &amp; Banner Slides (ကြော်ငြာစာသားများ)
                      </h3>
                      <p className="text-[11px] text-[#786446] mt-0.5">
                        Home မျက်နှာပြင်ရှိ Promotion Banner စာသားနှင့် ချိတ်ဆက်ထားသော ဂိမ်းများကို ပြင်ဆင်/ထည့်သွင်းနိုင်ပါသည်။
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPromoId(null);
                          onResetPromoSlides();
                          onNotify('Default Promotion Slides များကို ပြန်လည်ထည့်သွင်းပြီးပါပြီ။', 'info');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-[#786446] hover:text-[#292012] text-[11px] font-bold cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset Slides</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddPromoOpen((v) => !v)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#f59e0b] to-[#d97706] text-white text-[11px] font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{addPromoOpen ? 'Close Form' : 'Add Promotion'}</span>
                      </button>
                    </div>
                  </div>

                  {/* + Add Promotion Form */}
                  {addPromoOpen && (
                    <form
                      onSubmit={handleAddPromo}
                      className="p-3 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#292012]">
                          + New Promotion Slide
                        </span>
                        <button
                          type="button"
                          onClick={() => setAddPromoOpen(false)}
                          className="text-[11px] font-bold text-[#786446] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Promotion Tag (Kicker)
                          </label>
                          <input
                            type="text"
                            value={newPromoKicker}
                            onChange={(e) => setNewPromoKicker(e.target.value)}
                            placeholder="e.g. Weekend Bonus · MLBB"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Button Label
                          </label>
                          <input
                            type="text"
                            value={newPromoCtaLabel}
                            onChange={(e) => setNewPromoCtaLabel(e.target.value)}
                            placeholder="e.g. Top-Up Now"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-[#786446] mb-1">
                          Headline Title
                        </label>
                        <input
                          type="text"
                          value={newPromoTitle}
                          onChange={(e) => setNewPromoTitle(e.target.value)}
                          placeholder="e.g. Weekly Diamond Pass Special Price"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-[#786446] mb-1">
                          Promotion Description
                        </label>
                        <textarea
                          rows={2}
                          value={newPromoSubtitle}
                          onChange={(e) => setNewPromoSubtitle(e.target.value)}
                          placeholder="Promotion အကြောင်းအရာ စာသားထည့်သွင်းပါ..."
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706] resize-none"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Button Action
                          </label>
                          <select
                            value={newPromoActionType}
                            onChange={(e) =>
                              setNewPromoActionType(
                                e.target.value as 'game' | 'recharge' | 'news',
                              )
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none"
                          >
                            <option value="game">Open Linked Game</option>
                            <option value="recharge">Open Recharge Page</option>
                            <option value="news">Open Game News &amp; Events</option>
                          </select>
                        </div>

                        {newPromoActionType === 'game' && (
                          <div>
                            <label className="block text-[10px] font-bold text-[#786446] mb-1">
                              Linked Game
                            </label>
                            <select
                              value={newPromoTargetGameId}
                              onChange={(e) => setNewPromoTargetGameId(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none"
                            >
                              {editableGames.map((g) => (
                                <option key={g.id} value={g.id}>
                                  {g.title}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-[#786446] mb-1">
                          Banner Background Image (Optional URL or Upload)
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={newPromoImage}
                            onChange={(e) => setNewPromoImage(e.target.value)}
                            placeholder="https://... or upload"
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none"
                          />
                          <label className="px-2.5 py-1.5 rounded-lg bg-[#fef3c7] text-[#b45309] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0">
                            <ImagePlus className="w-3.5 h-3.5" />
                            <span>Upload</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) =>
                                handleImageFileUpload(e.target.files?.[0], (url) =>
                                  setNewPromoImage(url),
                                )
                              }
                            />
                          </label>
                        </div>
                      </div>

                      <div className="flex justify-end pt-1">
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-xs font-bold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Save Promotion</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Existing Promo Slides List */}
                <div className="space-y-2">
                  {safePromoSlides.length === 0 ? (
                    <div className="bg-white border border-dashed border-[#e8cfa0] rounded-2xl p-6 text-center text-xs text-[#786446]">
                      Promotion Slide မရှိသေးပါ။ Add Promotion ဖြင့် အသစ်ထည့်သွင်းနိုင်ပါသည်။
                    </div>
                  ) : (
                    safePromoSlides.map((slide, idx) => {
                      const isEditing = editingPromoId === slide.id;
                      const linkedGame = editableGames.find(
                        (g) => g.id === slide.targetGameId,
                      );
                      return (
                        <div
                          key={slide.id}
                          className="bg-white border border-[#f3e4c3] rounded-2xl p-3 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono-num text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-[#fef3c7] text-[#b45309]">
                                  #{idx + 1}
                                </span>
                                <span className="text-[11px] font-bold text-[#d97706] truncate">
                                  {slide.kicker}
                                </span>
                              </div>
                              <div className="text-xs font-bold text-[#292012] mt-1">
                                {slide.title}
                              </div>
                              {slide.subtitle && (
                                <p className="text-[11px] text-[#786446] mt-0.5 line-clamp-2">
                                  {slide.subtitle}
                                </p>
                              )}
                              <div className="text-[10px] text-[#9c8665] mt-1">
                                Button: <strong className="text-[#292012]">{slide.ctaLabel}</strong> ·{' '}
                                {slide.actionType === 'game'
                                  ? `Game: ${linkedGame?.title || slide.targetGameId || 'N/A'}`
                                  : slide.actionType === 'recharge'
                                    ? 'Action: Recharge Wallet'
                                    : 'Action: News & Events'}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  isEditing
                                    ? setEditingPromoId(null)
                                    : startEditPromo(slide)
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-[#fef3c7] text-[#b45309] text-[11px] font-bold cursor-pointer"
                              >
                                {isEditing ? 'Close' : 'Edit'}
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${slide.title}`}
                                onClick={() => {
                                  if (editingPromoId === slide.id) setEditingPromoId(null);
                                  onDeletePromoSlide(slide.id);
                                  onNotify('Promotion Slide ကို ဖျက်ပြီးပါပြီ။', 'info');
                                }}
                                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#9c8665] hover:text-red-600 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {isEditing && (
                            <div className="pt-2.5 border-t border-[#f3e4c3] space-y-2.5">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Promotion Tag (Kicker)
                                  </label>
                                  <input
                                    type="text"
                                    value={editPromoKicker}
                                    onChange={(e) => setEditPromoKicker(e.target.value)}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Button Label
                                  </label>
                                  <input
                                    type="text"
                                    value={editPromoCtaLabel}
                                    onChange={(e) => setEditPromoCtaLabel(e.target.value)}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                                  />
                                </div>
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                  Headline Title
                                </label>
                                <input
                                  type="text"
                                  value={editPromoTitle}
                                  onChange={(e) => setEditPromoTitle(e.target.value)}
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                  Promotion Description
                                </label>
                                <textarea
                                  rows={2}
                                  value={editPromoSubtitle}
                                  onChange={(e) => setEditPromoSubtitle(e.target.value)}
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706] resize-none"
                                />
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Button Action
                                  </label>
                                  <select
                                    value={editPromoActionType}
                                    onChange={(e) =>
                                      setEditPromoActionType(
                                        e.target.value as 'game' | 'recharge' | 'news',
                                      )
                                    }
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none"
                                  >
                                    <option value="game">Open Linked Game</option>
                                    <option value="recharge">Open Recharge Page</option>
                                    <option value="news">Open Game News &amp; Events</option>
                                  </select>
                                </div>

                                {editPromoActionType === 'game' && (
                                  <div>
                                    <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                      Linked Game
                                    </label>
                                    <select
                                      value={editPromoTargetGameId}
                                      onChange={(e) =>
                                        setEditPromoTargetGameId(e.target.value)
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none"
                                    >
                                      {editableGames.map((g) => (
                                        <option key={g.id} value={g.id}>
                                          {g.title}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                )}
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                  Banner Background Image (URL or Upload)
                                </label>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={editPromoImage}
                                    onChange={(e) => setEditPromoImage(e.target.value)}
                                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none"
                                  />
                                  <label className="px-2.5 py-1.5 rounded-lg bg-[#fef3c7] text-[#b45309] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0">
                                    <ImagePlus className="w-3.5 h-3.5" />
                                    <span>Upload</span>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      className="hidden"
                                      onChange={(e) =>
                                        handleImageFileUpload(e.target.files?.[0], (url) =>
                                          setEditPromoImage(url),
                                        )
                                      }
                                    />
                                  </label>
                                </div>
                              </div>

                              <div className="flex justify-end pt-1">
                                <button
                                  type="button"
                                  onClick={() => handleSavePromoEdit(slide.id)}
                                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-xs font-bold cursor-pointer"
                                >
                                  <Save className="w-3.5 h-3.5" />
                                  <span>Save Slide</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* TAB: MAIN PROMOTIONAL BANNER & GAME NEWS/EVENTS MANAGER */}
            {activeTab === 'newsbanner' && (
              <div className="space-y-4">
                {/* Section 1: Main Promotional Banner Auto-Slide Carousel Manager */}
                <div className="bg-white border border-[#f3e4c3] rounded-2xl p-4 space-y-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold text-[#292012] flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-purple-600 shrink-0" />
                        <span>
                          Main Banner Carousel Manager ({bannerCards.length} Cards)
                        </span>
                      </h3>
                      <p className="text-[11px] text-[#786446] mt-0.5">
                        Storefront Search Bar အောက်တွင် Banner Card များစွာကို Auto-Slide Carousel ဖြင့် ပြသနိုင်ပြီး စက္ကန့် Timer ကို စိတ်ကြိုက်သတ်မှတ်နိုင်ပါသည်။
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleToggleMainBannerVisible}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                          bannerEnabledInput
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                            : 'bg-stone-100 border-stone-300 text-stone-700 hover:bg-stone-200'
                        }`}
                      >
                        {bannerEnabledInput ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5" />
                        )}
                        <span>{bannerEnabledInput ? 'Carousel Shown' : 'Carousel Hidden'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleResetMainBanner}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-[#786446] hover:text-[#292012] text-[11px] font-bold cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setAddBannerCardOpen((v) => !v)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-[11px] font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{addBannerCardOpen ? 'Close Form' : 'Add New Banner Card'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Auto-Slide Timer Setting */}
                  <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-200 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#2e1065]">
                        <Clock className="w-3.5 h-3.5 text-purple-700 shrink-0" />
                        <span>Auto-Slide Interval (ရွှေ့မည့် စက္ကန့်သတ်မှတ်ရန်)</span>
                      </div>
                      <span className="font-mono-num text-[11px] font-bold text-purple-800">
                        Current: {bannerSlideIntervalInput}s
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {[3, 5, 8, 10].map((sec) => {
                        const selected = bannerSlideIntervalInput === sec;
                        return (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => handleSaveBannerInterval(sec)}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold font-mono-num border cursor-pointer transition-colors ${
                              selected
                                ? 'bg-purple-700 border-purple-700 text-white shadow-xs'
                                : 'bg-white border-purple-200 text-purple-900 hover:bg-purple-100'
                            }`}
                          >
                            {sec}s
                          </button>
                        );
                      })}

                      <div className="flex items-center gap-1.5 ml-auto">
                        <input
                          type="number"
                          min={1}
                          max={60}
                          value={bannerSlideIntervalInput}
                          onChange={(e) =>
                            setBannerSlideIntervalInput(
                              Math.max(1, Math.min(60, Number(e.target.value) || 1)),
                            )
                          }
                          aria-label="Custom auto-slide interval in seconds"
                          className="w-16 px-2 py-1.5 rounded-lg bg-white border border-purple-300 font-mono-num text-xs font-bold text-[#292012] text-center outline-none focus:border-purple-600"
                        />
                        <span className="text-[11px] font-bold text-[#786446]">sec</span>
                        <button
                          type="button"
                          onClick={() => handleSaveBannerInterval()}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-[11px] font-bold cursor-pointer"
                        >
                          <Save className="w-3 h-3" />
                          <span>Save Timer</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* + Add New Banner Card Form */}
                  {addBannerCardOpen && (
                    <form
                      onSubmit={handleAddBannerCard}
                      className="p-3.5 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#292012]">
                          + Add New Banner Card (Banner Card အသစ်ထည့်ရန်)
                        </span>
                        <button
                          type="button"
                          onClick={() => setAddBannerCardOpen(false)}
                          className="text-[11px] font-bold text-[#786446] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Title (ပင်မ ခေါင်းစဉ်)
                          </label>
                          <input
                            type="text"
                            value={newBannerTitleInput}
                            onChange={(e) => setNewBannerTitleInput(e.target.value)}
                            placeholder="e.g. MLBB Weekly Diamond Pass Promo"
                            className="w-full px-2.5 py-2 rounded-lg bg-white border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none focus:border-purple-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Badge / Tag (Optional)
                          </label>
                          <input
                            type="text"
                            value={newBannerBadgeInput}
                            onChange={(e) => setNewBannerBadgeInput(e.target.value)}
                            placeholder="e.g. Hot Promo · 24/7 Instant"
                            className="w-full px-2.5 py-2 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-purple-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-[#786446] mb-1">
                          Announcement / Description Text
                        </label>
                        <textarea
                          rows={2}
                          value={newBannerAnnouncementInput}
                          onChange={(e) => setNewBannerAnnouncementInput(e.target.value)}
                          placeholder="ကြေညာချက် သို့မဟုတ် Promotion အသေးစိတ် စာသား..."
                          className="w-full px-2.5 py-2 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-purple-500 resize-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-[#786446] mb-1">
                          Banner Image URL or Upload (Optional)
                        </label>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="text"
                            value={newBannerImageInput}
                            onChange={(e) => setNewBannerImageInput(e.target.value)}
                            placeholder="https://... or upload an image"
                            className="flex-1 min-w-[180px] px-2.5 py-2 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-purple-500"
                          />
                          <label className="px-3 py-2 rounded-lg bg-purple-100 text-purple-800 hover:bg-purple-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0">
                            <ImagePlus className="w-3.5 h-3.5" />
                            <span>{isUploadingNewBannerImg ? 'Uploading...' : 'Upload Image'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={isUploadingNewBannerImg}
                              className="hidden"
                              onChange={(e) => {
                                void handleBannerCardImageUpload('new', e.target.files?.[0]);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          {newBannerImageInput.trim() && (
                            <button
                              type="button"
                              onClick={() => setNewBannerImageInput('')}
                              className="px-2.5 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold cursor-pointer shrink-0"
                            >
                              Remove Img
                            </button>
                          )}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-[#786446] mb-1">
                          Seasonal Overlay Effect (ရာသီပွဲတော် Animation ရွေးချယ်ရန်)
                        </label>
                        <select
                          value={newBannerSeasonalTheme}
                          onChange={(e) =>
                            setNewBannerSeasonalTheme(
                              normalizeBannerSeasonSetting(e.target.value),
                            )
                          }
                          className="w-full px-2.5 py-2 rounded-lg bg-white border border-[#e8cfa0] text-xs font-medium text-[#292012] outline-none focus:border-purple-500"
                        >
                          {BANNER_SEASON_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#292012] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newBannerEnabledInput}
                            onChange={(e) => setNewBannerEnabledInput(e.target.checked)}
                            className="w-4 h-4 accent-purple-700"
                          />
                          <span>Show in Carousel</span>
                        </label>
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Save Banner Card</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Banner Cards List */}
                  <div className="space-y-2.5">
                    {bannerCards.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#e8cfa0] bg-[#fffaf0] p-6 text-center space-y-2">
                        <p className="text-xs font-bold text-[#292012]">
                          Main Banner Card မရှိသေးပါ။
                        </p>
                        <p className="text-[11px] text-[#786446]">
                          &ldquo;Add New Banner Card&rdquo; ကိုနှိပ်ပြီး Banner Card အသစ်များ ထည့်သွင်းနိုင်ပါသည်။
                        </p>
                      </div>
                    ) : (
                      bannerCards.map((card, cardIdx) => {
                        const isEditingCard = editingBannerCardId === card.id;
                        const isConfirmDeleteCard = confirmDeleteBannerCardId === card.id;
                        const isCardEnabled = card.enabled !== false;
                        return (
                          <div
                            key={card.id}
                            className={`rounded-2xl border p-3 space-y-2.5 transition-opacity ${
                              isCardEnabled
                                ? 'bg-gradient-to-br from-[#faf8ff] via-[#f5f3ff] to-[#eef2ff] border-[#d8b4fe]/90'
                                : 'bg-stone-50 border-dashed border-stone-300 opacity-75'
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2.5">
                              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                <span className="w-6 h-6 rounded-lg bg-purple-700 text-white font-mono-num text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                                  {cardIdx + 1}
                                </span>
                                {card.imageUrl && (
                                  <div className="w-14 h-14 rounded-xl overflow-hidden border border-[#c4b5fd] bg-white shrink-0">
                                    <img
                                      src={card.imageUrl}
                                      alt={card.title}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                )}
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  {card.badgeText && (
                                    <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#ddd6fe] text-[#5b21b6] text-[10px] font-extrabold uppercase tracking-wide">
                                      <Sparkles className="w-2.5 h-2.5 shrink-0" />
                                      <span className="truncate">{card.badgeText}</span>
                                    </div>
                                  )}
                                  <div className="text-xs sm:text-sm font-extrabold text-[#2e1065] leading-snug truncate">
                                    {card.title}
                                  </div>
                                  {card.announcementText && (
                                    <p className="text-[11px] text-[#4c1d95]/90 leading-relaxed line-clamp-2">
                                      {card.announcementText}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  aria-label="Move banner card up"
                                  disabled={cardIdx === 0}
                                  onClick={() => handleMoveBannerCard(cardIdx, -1)}
                                  className="w-7 h-7 rounded-lg bg-white border border-purple-200 text-purple-800 flex items-center justify-center disabled:opacity-40 cursor-pointer"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label="Move banner card down"
                                  disabled={cardIdx === bannerCards.length - 1}
                                  onClick={() => handleMoveBannerCard(cardIdx, 1)}
                                  className="w-7 h-7 rounded-lg bg-white border border-purple-200 text-purple-800 flex items-center justify-center disabled:opacity-40 cursor-pointer"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleBannerCardEnabled(card.id)}
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                                    isCardEnabled
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                      : 'bg-white border-stone-300 text-stone-600'
                                  }`}
                                >
                                  {isCardEnabled ? (
                                    <Eye className="w-3 h-3" />
                                  ) : (
                                    <EyeOff className="w-3 h-3" />
                                  )}
                                  <span>{isCardEnabled ? 'Shown' : 'Hidden'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    isEditingCard
                                      ? setEditingBannerCardId(null)
                                      : startEditBannerCard(card)
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-[#fef3c7] text-[#b45309] text-[11px] font-bold cursor-pointer"
                                >
                                  {isEditingCard ? 'Close' : 'Edit'}
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete banner card ${card.title}`}
                                  onClick={() =>
                                    setConfirmDeleteBannerCardId(
                                      isConfirmDeleteCard ? null : card.id,
                                    )
                                  }
                                  className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer ${
                                    isConfirmDeleteCard
                                      ? 'bg-red-600 text-white'
                                      : 'bg-white border border-red-200 text-red-600 hover:bg-red-50'
                                  }`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {isConfirmDeleteCard && (
                              <div
                                role="alertdialog"
                                className="p-2.5 rounded-xl bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-2"
                              >
                                <span className="text-[11px] font-bold text-red-800">
                                  Delete &ldquo;{card.title}&rdquo; banner card?
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteBannerCardId(null)}
                                    className="px-2.5 py-1 rounded-lg bg-white border border-red-200 text-[11px] font-bold text-[#292012] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteBannerCard(card.id)}
                                    className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold cursor-pointer"
                                  >
                                    Confirm Delete
                                  </button>
                                </div>
                              </div>
                            )}

                            {isEditingCard && (
                              <div className="pt-2.5 border-t border-purple-200 space-y-2.5">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                      Title (ပင်မ ခေါင်းစဉ်)
                                    </label>
                                    <input
                                      type="text"
                                      value={editBannerTitleInput}
                                      onChange={(e) => setEditBannerTitleInput(e.target.value)}
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-purple-200 text-xs font-bold text-[#292012] outline-none focus:border-purple-600"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                      Badge / Tag Text
                                    </label>
                                    <input
                                      type="text"
                                      value={editBannerBadgeInput}
                                      onChange={(e) => setEditBannerBadgeInput(e.target.value)}
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-purple-200 text-xs text-[#292012] outline-none focus:border-purple-600"
                                    />
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Announcement / Description Text
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={editBannerAnnouncementInput}
                                    onChange={(e) =>
                                      setEditBannerAnnouncementInput(e.target.value)
                                    }
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-purple-200 text-xs text-[#292012] outline-none focus:border-purple-600 resize-none"
                                  />
                                </div>

                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Banner Image URL or Upload (Optional)
                                  </label>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={editBannerImageInput}
                                      onChange={(e) => setEditBannerImageInput(e.target.value)}
                                      placeholder="https://... or upload an image"
                                      className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-white border border-purple-200 text-xs text-[#292012] outline-none focus:border-purple-600"
                                    />
                                    <label className="px-2.5 py-1.5 rounded-lg bg-purple-100 text-purple-800 hover:bg-purple-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0">
                                      <ImagePlus className="w-3.5 h-3.5" />
                                      <span>
                                        {isUploadingEditBannerImg ? 'Uploading...' : 'Upload Image'}
                                      </span>
                                      <input
                                        type="file"
                                        accept="image/*"
                                        disabled={isUploadingEditBannerImg}
                                        className="hidden"
                                        onChange={(e) => {
                                          void handleBannerCardImageUpload(
                                            'edit',
                                            e.target.files?.[0],
                                          );
                                          e.target.value = '';
                                        }}
                                      />
                                    </label>
                                    {editBannerImageInput.trim() && (
                                      <button
                                        type="button"
                                        onClick={() => setEditBannerImageInput('')}
                                        className="px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold cursor-pointer shrink-0"
                                      >
                                        Remove Img
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Seasonal Overlay Effect (ရာသီပွဲတော် Animation)
                                  </label>
                                  <select
                                    value={editBannerSeasonalTheme}
                                    onChange={(e) =>
                                      setEditBannerSeasonalTheme(
                                        normalizeBannerSeasonSetting(e.target.value),
                                      )
                                    }
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-purple-200 text-xs font-medium text-[#292012] outline-none focus:border-purple-600"
                                  >
                                    {BANNER_SEASON_OPTIONS.map((opt) => (
                                      <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                <div className="flex items-center justify-between gap-2 pt-1">
                                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#292012] cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={editBannerEnabledInput}
                                      onChange={(e) =>
                                        setEditBannerEnabledInput(e.target.checked)
                                      }
                                      className="w-4 h-4 accent-purple-700"
                                    />
                                    <span>Visible in Carousel</span>
                                  </label>

                                  <button
                                    type="button"
                                    onClick={() => handleSaveBannerCardEdit(card.id)}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold cursor-pointer"
                                  >
                                    <Save className="w-3.5 h-3.5" />
                                    <span>Save Card</span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Section 2: Game News & Events Manager */}
                <div className="bg-white border border-[#f3e4c3] rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold text-[#292012] flex items-center gap-1.5">
                        <Newspaper className="w-4 h-4 text-purple-600 shrink-0" />
                        <span>Game News &amp; Events Manager ({safeNewsEvents.length} Cards)</span>
                      </h3>
                      <p className="text-[11px] text-[#786446] mt-0.5">
                        Customer များ မြင်တွေ့ရသော &ldquo;Game News &amp; Events&rdquo; ကတ်များကို Add, Edit, Delete နှင့် Reorder ပြုလုပ်နိုင်ပါသည်။
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleResetNewsEventsDefaults}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-[#786446] hover:text-[#292012] text-[11px] font-bold cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset Defaults</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddNewsOpen((v) => !v)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-[11px] font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{addNewsOpen ? 'Close Form' : 'Add News / Event'}</span>
                      </button>
                    </div>
                  </div>

                  {/* + Add News / Event Form */}
                  {addNewsOpen && (
                    <form
                      onSubmit={handleAddNewsEvent}
                      className="p-3.5 rounded-xl bg-purple-50/60 border border-purple-200 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#292012]">
                          + New Game News / Event Card
                        </span>
                        <button
                          type="button"
                          onClick={() => setAddNewsOpen(false)}
                          className="text-[11px] font-bold text-[#786446] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Game Name
                          </label>
                          <input
                            type="text"
                            value={newNewsGameName}
                            onChange={(e) => setNewNewsGameName(e.target.value)}
                            placeholder="e.g. Mobile Legends"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-purple-200 text-xs text-[#292012] outline-none focus:border-purple-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Date / Period Label
                          </label>
                          <input
                            type="text"
                            value={newNewsDateRange}
                            onChange={(e) => setNewNewsDateRange(e.target.value)}
                            placeholder="e.g. Dec 08 - Dec 15"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-purple-200 text-xs text-[#292012] outline-none focus:border-purple-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Badge Tag (Optional)
                          </label>
                          <input
                            type="text"
                            value={newNewsHighlight}
                            onChange={(e) => setNewNewsHighlight(e.target.value)}
                            placeholder="e.g. Instant Delivery"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-purple-200 text-xs text-[#292012] outline-none focus:border-purple-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-[#786446] mb-1">
                          Headline Title
                        </label>
                        <input
                          type="text"
                          value={newNewsTitle}
                          onChange={(e) => setNewNewsTitle(e.target.value)}
                          placeholder="e.g. Collector & Aspirants Phase Event"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-purple-200 text-xs font-bold text-[#292012] outline-none focus:border-purple-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-[#786446] mb-1">
                          Description Text
                        </label>
                        <textarea
                          rows={2}
                          value={newNewsSummary}
                          onChange={(e) => setNewNewsSummary(e.target.value)}
                          placeholder="Event အကြောင်းအရာ စာသားထည့်သွင်းပါ..."
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-purple-200 text-xs text-[#292012] outline-none focus:border-purple-500 resize-none"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Target Game Link
                          </label>
                          <select
                            value={newNewsTargetGameId}
                            onChange={(e) => setNewNewsTargetGameId(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-purple-200 text-xs font-bold text-[#292012] outline-none"
                          >
                            <option value="">Auto-match by Game Name</option>
                            <option value="none">No Game Link (Info Only)</option>
                            {editableGames.map((g) => (
                              <option key={g.id} value={g.id}>
                                Go to {g.shortTitle} Top-Up ({g.title})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Link Button Text (Optional override)
                          </label>
                          <input
                            type="text"
                            value={newNewsCtaLabel}
                            onChange={(e) => setNewNewsCtaLabel(e.target.value)}
                            placeholder="e.g. Go to Mobile Legends Top-Up"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-purple-200 text-xs text-[#292012] outline-none focus:border-purple-500"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end pt-1">
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-xs font-bold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Card &amp; Save</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {/* News & Events List */}
                  {safeNewsEvents.length === 0 ? (
                    <div className="rounded-xl bg-[#fffaf0] border border-[#f3e4c3] p-5 text-center space-y-2">
                      <p className="text-xs font-bold text-[#292012]">
                        News &amp; Events ကတ်များ မရှိသေးပါ။
                      </p>
                      <p className="text-[11px] text-[#786446]">
                        &ldquo;Add News / Event&rdquo; ကိုနှိပ်ပြီး ကတ်အသစ်ထည့်သွင်းနိုင်ပါသည်။
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {safeNewsEvents.map((ev, index) => {
                        const isEditing = editingNewsId === ev.id;
                        const isConfirmingDelete = confirmDeleteNewsId === ev.id;
                        const linkedGame =
                          ev.targetGameId === 'none'
                            ? undefined
                            : (ev.targetGameId
                                ? editableGames.find((g) => g.id === ev.targetGameId)
                                : undefined) ||
                              editableGames.find(
                                (g) =>
                                  (g.title || '').toLowerCase() ===
                                  (ev.gameName || '').trim().toLowerCase(),
                              );
                        const dateMeta = [ev.dateRange, ev.highlight]
                          .map((p) => (p || '').trim())
                          .filter(Boolean)
                          .join(' · ');

                        return (
                          <div
                            key={ev.id}
                            className="bg-[#fffaf0] border border-[#e8cfa0] rounded-xl p-3 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                  <span className="font-mono-num font-bold text-[#786446]">
                                    #{index + 1}
                                  </span>
                                  <span className="font-extrabold text-purple-800">
                                    {ev.gameName}
                                  </span>
                                  {dateMeta && (
                                    <span className="text-[#786446]">{dateMeta}</span>
                                  )}
                                </div>
                                <div className="text-xs font-bold text-[#292012]">
                                  {ev.title}
                                </div>
                                {ev.summary && (
                                  <p className="text-[11px] text-[#786446] leading-relaxed">
                                    {ev.summary}
                                  </p>
                                )}
                                <div className="text-[10px] font-bold text-[#9a7b4f]">
                                  Link:{' '}
                                  {linkedGame
                                    ? ev.ctaLabel?.trim() ||
                                      `Go to ${linkedGame.shortTitle} Top-Up`
                                    : 'No game link'}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={index === 0}
                                  onClick={() => handleMoveNewsEvent(index, 'up')}
                                  aria-label="Move card up"
                                  title="Move Up"
                                  className="w-7 h-7 rounded-lg bg-white border border-[#e8cfa0] text-[#786446] hover:text-[#292012] flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={index === safeNewsEvents.length - 1}
                                  onClick={() => handleMoveNewsEvent(index, 'down')}
                                  aria-label="Move card down"
                                  title="Move Down"
                                  className="w-7 h-7 rounded-lg bg-white border border-[#e8cfa0] text-[#786446] hover:text-[#292012] flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    isEditing ? setEditingNewsId(null) : startEditNewsEvent(ev)
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-white border border-[#e8cfa0] text-[11px] font-bold text-[#292012] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>{isEditing ? 'Close' : 'Edit'}</span>
                                </button>

                                {isConfirmingDelete ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteNewsEvent(ev.id)}
                                      className="px-2 py-1 rounded-lg bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteNewsId(null)}
                                      className="px-2 py-1 rounded-lg bg-white border border-[#e8cfa0] text-[#786446] text-[10px] font-bold cursor-pointer"
                                    >
                                      No
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteNewsId(ev.id)}
                                    aria-label="Delete news event card"
                                    className="px-2 py-1 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {isEditing && (
                              <div className="p-3 rounded-xl bg-white border border-purple-200 space-y-2.5">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                  <div>
                                    <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                      Game Name
                                    </label>
                                    <input
                                      type="text"
                                      value={editNewsGameName}
                                      onChange={(e) => setEditNewsGameName(e.target.value)}
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-purple-500"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                      Date / Period Label
                                    </label>
                                    <input
                                      type="text"
                                      value={editNewsDateRange}
                                      onChange={(e) => setEditNewsDateRange(e.target.value)}
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-purple-500"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                      Badge Tag (Optional)
                                    </label>
                                    <input
                                      type="text"
                                      value={editNewsHighlight}
                                      onChange={(e) => setEditNewsHighlight(e.target.value)}
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-purple-500"
                                    />
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Headline Title
                                  </label>
                                  <input
                                    type="text"
                                    value={editNewsTitle}
                                    onChange={(e) => setEditNewsTitle(e.target.value)}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none focus:border-purple-500"
                                  />
                                </div>

                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Description Text
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={editNewsSummary}
                                    onChange={(e) => setEditNewsSummary(e.target.value)}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-purple-500 resize-none"
                                  />
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                      Target Game Link
                                    </label>
                                    <select
                                      value={editNewsTargetGameId}
                                      onChange={(e) => setEditNewsTargetGameId(e.target.value)}
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none"
                                    >
                                      <option value="">Auto-match by Game Name</option>
                                      <option value="none">No Game Link (Info Only)</option>
                                      {editableGames.map((g) => (
                                        <option key={g.id} value={g.id}>
                                          Go to {g.shortTitle} Top-Up ({g.title})
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                      Link Button Text (Optional override)
                                    </label>
                                    <input
                                      type="text"
                                      value={editNewsCtaLabel}
                                      onChange={(e) => setEditNewsCtaLabel(e.target.value)}
                                      placeholder="e.g. Go to Mobile Legends Top-Up"
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-purple-500"
                                    />
                                  </div>
                                </div>

                                <div className="flex justify-end gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => setEditingNewsId(null)}
                                    className="px-3 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs font-bold text-[#786446] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveNewsEventEdit(ev.id)}
                                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold cursor-pointer"
                                  >
                                    <Save className="w-3.5 h-3.5" />
                                    <span>Save Card</span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB: VIP LEVELS MANAGEMENT */}
            {activeTab === 'vip' && (
              <div className="space-y-3">
                <div className="bg-white border border-[#f3e4c3] rounded-2xl p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold text-[#292012]">
                        VIP Levels, Discount (%) &amp; Claim Bonus (MMK)
                      </h3>
                      <p className="text-[11px] text-[#786446] mt-0.5">
                        Customer များ၏ ဝယ်ယူပြီးစီးသည့် (Completed) Game/Gear Order စုစုပေါင်းအပေါ် မူတည်၍ Discount % နှင့် Claim Bonus များ သတ်မှတ်နိုင်ပါသည်။
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingVipId(null);
                          setConfirmDeleteVipId(null);
                          onResetVipLevels();
                          onNotify('Default VIP 1 (30,000 MMK · 1% · 5 MMK Bonus) သို့ ပြန်လည်သတ်မှတ်ပြီးပါပြီ။', 'info');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-[#786446] hover:text-[#292012] text-[11px] font-bold cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset Default</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddVipOpen((v) => !v)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#f59e0b] to-[#d97706] text-white text-[11px] font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{addVipOpen ? 'Close Form' : 'Add VIP Level'}</span>
                      </button>
                    </div>
                  </div>

                  {/* + Add VIP Level Form */}
                  {addVipOpen && (
                    <form
                      onSubmit={handleAddVipLevel}
                      className="p-3 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#292012]">
                          + New VIP Level
                        </span>
                        <button
                          type="button"
                          onClick={() => setAddVipOpen(false)}
                          className="text-[11px] font-bold text-[#786446] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Level Name (ဥပမာ VIP 2)
                          </label>
                          <input
                            type="text"
                            value={newVipName}
                            onChange={(e) => setNewVipName(e.target.value)}
                            placeholder="VIP 2"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Required Completed Spend (MMK)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={newVipRequiredMmk}
                            onChange={(e) => setNewVipRequiredMmk(e.target.value)}
                            placeholder="100000"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Discount (%)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={90}
                            step="any"
                            value={newVipDiscountPercent}
                            onChange={(e) => setNewVipDiscountPercent(e.target.value)}
                            placeholder="2"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            VIP Claim Bonus (MMK)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={newVipBonusMmk}
                            onChange={(e) => setNewVipBonusMmk(e.target.value)}
                            placeholder="5"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Badge Color
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {VIP_COLOR_PRESETS.map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => setNewVipColor(preset.id)}
                                className={`px-2 py-1 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                                  newVipColor === preset.id
                                    ? `${preset.badgeClass} ring-2 ring-[#d97706]/30`
                                    : 'bg-white border-[#e8cfa0] text-[#786446]'
                                }`}
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: preset.dotColor }}
                                />
                                <span>{preset.label}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Badge Icon
                          </label>
                          <div className="flex items-center gap-1.5">
                            {VIP_ICON_OPTIONS.map((icon) => (
                              <button
                                key={icon}
                                type="button"
                                onClick={() => setNewVipIcon(icon)}
                                className={`w-8 h-8 rounded-lg border text-sm flex items-center justify-center cursor-pointer ${
                                  newVipIcon === icon
                                    ? 'bg-[#fef3c7] border-[#d97706]'
                                    : 'bg-white border-[#e8cfa0]'
                                }`}
                              >
                                {icon}
                              </button>
                            ))}
                            <input
                              type="text"
                              value={newVipIcon}
                              onChange={(e) => setNewVipIcon(e.target.value)}
                              maxLength={4}
                              className="w-14 px-2 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-center text-[#292012] outline-none"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <label className="flex items-center gap-2 text-xs font-medium text-[#292012] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newVipEnabled}
                            onChange={(e) => setNewVipEnabled(e.target.checked)}
                            className="w-4 h-4 accent-[#d97706]"
                          />
                          <span>Active (ဖွင့်ထားမည်)</span>
                        </label>
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-xs font-bold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Save VIP Level</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Configured VIP Tiers List */}
                {sortedVipLevels.length === 0 ? (
                  <div className="bg-white border border-dashed border-[#e8cfa0] rounded-2xl p-6 text-center text-xs text-[#786446]">
                    VIP Level သတ်မှတ်ထားခြင်း မရှိသေးပါ။ Add VIP Level သို့မဟုတ် Reset Default ကို နှိပ်ပါ။
                  </div>
                ) : (
                  <div className="space-y-2">
                    {sortedVipLevels.map((tier, idx) => {
                      const preset = getVipColorPreset(tier.badgeColor);
                      const isEditing = editingVipId === tier.id;
                      const isConfirmDelete = confirmDeleteVipId === tier.id;
                      const isActive = tier.enabled !== false;
                      const bonusMmk = Math.round(Number(tier.bonusAmountMmk) || 0);

                      return (
                        <div
                          key={tier.id}
                          className={`bg-white border rounded-2xl p-3 space-y-2.5 ${
                            isActive ? 'border-[#f3e4c3]' : 'border-red-200/70 opacity-75'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className={`w-10 h-10 rounded-xl bg-gradient-to-br ${preset.cardGradient} text-white flex items-center justify-center text-base font-bold shrink-0 shadow-xs`}
                              >
                                {tier.badgeIcon || '⭐'}
                              </div>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono-num text-[10px] font-bold text-[#9c8665]">
                                    #{idx + 1}
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-extrabold ${preset.badgeClass}`}
                                  >
                                    <span>{tier.name}</span>
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[#15803d] font-mono-num text-[10px] font-extrabold">
                                    -{Number(tier.discountPercent) || 0}% OFF
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-[#fef3c7] border border-[#e8cfa0] text-[#b45309] font-mono-num text-[10px] font-extrabold">
                                    +{formatMmk(bonusMmk)} Bonus
                                  </span>
                                  {!isActive && (
                                    <span className="px-1.5 py-0.5 rounded bg-red-50 text-red-600 text-[10px] font-bold">
                                      Paused (ပိတ်ထားသည်)
                                    </span>
                                  )}
                                </div>
                                <div className="font-mono-num text-[11px] text-[#786446] mt-1">
                                  Completed Spend ≥{' '}
                                  <strong className="text-[#292012]">
                                    {formatMmk(Math.round(Number(tier.requiredAmountMmk) || 0))}
                                  </strong>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdateVipLevel(tier.id, { enabled: !isActive });
                                  onNotify(
                                    !isActive
                                      ? `${tier.name} ကို ပြန်ဖွင့်ပြီးပါပြီ။`
                                      : `${tier.name} ကို ယာယီပိတ်ထားပါပြီ။`,
                                    'info',
                                  );
                                }}
                                className={`px-2 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                                  isActive
                                    ? 'bg-emerald-50 text-[#15803d] border border-emerald-200'
                                    : 'bg-stone-100 text-stone-600 border border-stone-200'
                                }`}
                              >
                                {isActive ? 'Active' : 'Paused'}
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  isEditing ? setEditingVipId(null) : startEditVipLevel(tier)
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-[#fef3c7] text-[#b45309] text-[11px] font-bold cursor-pointer"
                              >
                                {isEditing ? 'Close' : 'Edit'}
                              </button>

                              {isConfirmDelete ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (editingVipId === tier.id) setEditingVipId(null);
                                      setConfirmDeleteVipId(null);
                                      onDeleteVipLevel(tier.id);
                                      onNotify(`${tier.name} ကို ဖျက်ပြီးပါပြီ။`, 'info');
                                    }}
                                    className="px-2 py-1.5 rounded-lg bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteVipId(null)}
                                    className="px-2 py-1.5 rounded-lg bg-stone-100 text-[#786446] text-[10px] font-bold cursor-pointer"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  aria-label={`Delete ${tier.name}`}
                                  onClick={() => setConfirmDeleteVipId(tier.id)}
                                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#9c8665] hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {isEditing && (
                            <div className="pt-2.5 border-t border-[#f3e4c3] space-y-2.5">
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Level Name
                                  </label>
                                  <input
                                    type="text"
                                    value={editVipName}
                                    onChange={(e) => setEditVipName(e.target.value)}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Required Completed Spend (MMK)
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    step="any"
                                    value={editVipRequiredMmk}
                                    onChange={(e) => setEditVipRequiredMmk(e.target.value)}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Discount (%)
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    max={90}
                                    step="any"
                                    value={editVipDiscountPercent}
                                    onChange={(e) => setEditVipDiscountPercent(e.target.value)}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    VIP Claim Bonus (MMK)
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    step="any"
                                    value={editVipBonusMmk}
                                    onChange={(e) => setEditVipBonusMmk(e.target.value)}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                                  />
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Badge Color
                                  </label>
                                  <div className="flex flex-wrap gap-1.5">
                                    {VIP_COLOR_PRESETS.map((presetOpt) => (
                                      <button
                                        key={presetOpt.id}
                                        type="button"
                                        onClick={() => setEditVipColor(presetOpt.id)}
                                        className={`px-2 py-1 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                                          editVipColor === presetOpt.id
                                            ? `${presetOpt.badgeClass} ring-2 ring-[#d97706]/30`
                                            : 'bg-[#fffaf0] border-[#e8cfa0] text-[#786446]'
                                        }`}
                                      >
                                        <span
                                          className="w-2.5 h-2.5 rounded-full shrink-0"
                                          style={{ backgroundColor: presetOpt.dotColor }}
                                        />
                                        <span>{presetOpt.label}</span>
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                    Badge Icon
                                  </label>
                                  <div className="flex items-center gap-1.5">
                                    {VIP_ICON_OPTIONS.map((icon) => (
                                      <button
                                        key={icon}
                                        type="button"
                                        onClick={() => setEditVipIcon(icon)}
                                        className={`w-8 h-8 rounded-lg border text-sm flex items-center justify-center cursor-pointer ${
                                          editVipIcon === icon
                                            ? 'bg-[#fef3c7] border-[#d97706]'
                                            : 'bg-[#fffaf0] border-[#e8cfa0]'
                                        }`}
                                      >
                                        {icon}
                                      </button>
                                    ))}
                                    <input
                                      type="text"
                                      value={editVipIcon}
                                      onChange={(e) => setEditVipIcon(e.target.value)}
                                      maxLength={4}
                                      className="w-14 px-2 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-center text-[#292012] outline-none"
                                    />
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center justify-between pt-1">
                                <label className="flex items-center gap-2 text-xs font-medium text-[#292012] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={editVipEnabled}
                                    onChange={(e) => setEditVipEnabled(e.target.checked)}
                                    className="w-4 h-4 accent-[#d97706]"
                                  />
                                  <span>Active (ဖွင့်ထားမည်)</span>
                                </label>
                                <button
                                  type="button"
                                  onClick={() => handleSaveVipEdit(tier.id)}
                                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-xs font-bold cursor-pointer"
                                >
                                  <Save className="w-3.5 h-3.5" />
                                  <span>Save VIP Level</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Customer VIP Bonus Claims & Admin Reset */}
                <div className="bg-white border border-[#f3e4c3] rounded-2xl p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-xs font-bold text-[#292012] inline-flex items-center gap-1.5">
                          <Gift className="w-3.5 h-3.5 text-[#d97706]" />
                          <span>VIP Bonus Claims History &amp; Reset ({enrichedVipClaims.length})</span>
                        </h4>
                        {totalVipBonusPaidMmk > 0 && (
                          <span className="font-mono-num px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-extrabold">
                            Total Paid: +{formatMmk(totalVipBonusPaidMmk)}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#786446] mt-0.5">
                        Bonus ယူပြီးသော Customer အမည်/ဖုန်း၊ VIP Level၊ Bonus ပမာဏ နှင့် ရက်စွဲ/အချိန် မှတ်တမ်းများ ဖြစ်ပါသည်။
                      </p>
                    </div>
                    {enrichedVipClaims.length > 0 && (
                      confirmResetAllClaims ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              setConfirmResetAllClaims(false);
                              try {
                                await onResetAllVipClaims();
                                onNotify('VIP Bonus Claim မှတ်တမ်းအားလုံးကို Reset လုပ်ပြီးပါပြီ။', 'info');
                              } catch (err) {
                                onNotify(
                                  err instanceof Error ? err.message : 'Failed to reset VIP claims',
                                  'error',
                                );
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                          >
                            Confirm Reset All
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmResetAllClaims(false)}
                            className="px-2 py-1.5 rounded-lg bg-stone-100 text-[#786446] text-[10px] font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmResetAllClaims(true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold hover:bg-red-100 cursor-pointer shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset All Claims</span>
                        </button>
                      )
                    )}
                  </div>

                  {enrichedVipClaims.length > 0 && (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#9c8665] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={vipClaimSearchInput}
                        onChange={(e) => setVipClaimSearchInput(e.target.value)}
                        placeholder="Customer အမည် / ဖုန်း / VIP Level ဖြင့် ရှာဖွေရန်..."
                        className="w-full pl-8 pr-8 py-1.5 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] placeholder-[#a89578] outline-none focus:border-[#d97706]"
                      />
                      {vipClaimSearchInput && (
                        <button
                          type="button"
                          onClick={() => setVipClaimSearchInput('')}
                          aria-label="Clear search"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9c8665] hover:text-[#292012] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {enrichedVipClaims.length === 0 ? (
                    <div className="rounded-xl bg-[#fffaf0] border border-dashed border-[#e8cfa0] p-4 text-center text-[11px] text-[#786446]">
                      VIP Bonus Claim ရယူထားသော မှတ်တမ်း မရှိသေးပါ။
                    </div>
                  ) : filteredVipClaims.length === 0 ? (
                    <div className="rounded-xl bg-[#fffaf0] border border-dashed border-[#e8cfa0] p-4 text-center text-[11px] text-[#786446]">
                      &ldquo;{vipClaimSearchInput}&rdquo; နှင့် ကိုက်ညီသော VIP Bonus Claim မှတ်တမ်း မတွေ့ပါ။
                    </div>
                  ) : (
                    <>
                      {/* Desktop Table View */}
                      <div className="hidden md:block overflow-x-auto rounded-xl border border-[#f3e4c3]">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-[#fff7e6] border-b border-[#f3e4c3] text-[10px] font-extrabold uppercase tracking-wider text-[#786446]">
                              <th className="py-2 px-3">Customer (အမည် / ဖုန်း)</th>
                              <th className="py-2 px-3">VIP Level</th>
                              <th className="py-2 px-3">Bonus (MMK)</th>
                              <th className="py-2 px-3">Claimed Date &amp; Time</th>
                              <th className="py-2 px-3 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#f3e4c3]/70 bg-white">
                            {filteredVipClaims.map((claim) => {
                              const isConfirmReset = confirmResetClaimId === claim.id;
                              const tierPreset = getVipColorPreset(claim.tierColor);
                              return (
                                <tr key={claim.id} className="hover:bg-[#fffaf0]/80 transition-colors">
                                  <td className="py-2 px-3 align-middle">
                                    <div className="text-xs font-bold text-[#292012]">
                                      {claim.displayName}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#786446] font-mono-num mt-0.5">
                                      {claim.displayPhone ? (
                                        <span className="inline-flex items-center gap-1">
                                          <Phone className="w-2.5 h-2.5 text-[#b45309]" />
                                          <span>{claim.displayPhone}</span>
                                        </span>
                                      ) : (
                                        <span>{claim.displayEmail || claim.userId}</span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-2 px-3 align-middle">
                                    <span
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${tierPreset.badgeClass}`}
                                    >
                                      <span>{claim.tierIcon}</span>
                                      <span>{claim.tierName}</span>
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 align-middle">
                                    <span className="font-mono-num text-xs font-extrabold text-[#15803d]">
                                      +{formatMmk(claim.bonusAmountMmk)}
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 align-middle">
                                    <span className="font-mono-num text-[11px] text-[#5e4d34] inline-flex items-center gap-1">
                                      <Clock className="w-3 h-3 text-[#9c8665]" />
                                      <span>{claim.claimedAt || 'Recorded'}</span>
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 align-middle text-right">
                                    {isConfirmReset ? (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            setConfirmResetClaimId(null);
                                            try {
                                              await onResetVipClaim(claim.id);
                                              onNotify(
                                                `${claim.tierName} Claim ကို Reset လုပ်ပြီးပါပြီ (ပြန် Claim နိုင်ပါပြီ)။`,
                                                'info',
                                              );
                                            } catch (err) {
                                              onNotify(
                                                err instanceof Error
                                                  ? err.message
                                                  : 'Failed to reset VIP claim',
                                                'error',
                                              );
                                            }
                                          }}
                                          className="px-2 py-1 rounded-lg bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                                        >
                                          Allow Re-claim
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmResetClaimId(null)}
                                          className="px-2 py-1 rounded-lg bg-stone-100 text-[#786446] text-[10px] font-bold cursor-pointer"
                                        >
                                          No
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmResetClaimId(claim.id)}
                                        className="px-2.5 py-1 rounded-lg bg-white border border-[#e8cfa0] text-[#786446] hover:text-red-600 text-[10px] font-bold cursor-pointer"
                                      >
                                        Reset Claim
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile Card View */}
                      <div className="md:hidden space-y-2">
                        {filteredVipClaims.map((claim) => {
                          const isConfirmReset = confirmResetClaimId === claim.id;
                          const tierPreset = getVipColorPreset(claim.tierColor);
                          return (
                            <div
                              key={claim.id}
                              className="rounded-xl bg-[#fffaf0] border border-[#f3e4c3] p-2.5 space-y-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-[#292012] truncate">
                                    {claim.displayName}
                                  </div>
                                  <div className="font-mono-num text-[10px] font-semibold text-[#786446] mt-0.5">
                                    {claim.displayPhone || claim.displayEmail || claim.userId}
                                  </div>
                                </div>
                                <span className="font-mono-num text-xs font-extrabold text-[#15803d] shrink-0">
                                  +{formatMmk(claim.bonusAmountMmk)}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#f3e4c3]/80">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${tierPreset.badgeClass}`}
                                  >
                                    <span>{claim.tierIcon}</span>
                                    <span>{claim.tierName}</span>
                                  </span>
                                  <span className="font-mono-num text-[10px] text-[#786446] inline-flex items-center gap-1">
                                    <Clock className="w-2.5 h-2.5 text-[#9c8665]" />
                                    <span>{claim.claimedAt || 'Recorded'}</span>
                                  </span>
                                </div>

                                {isConfirmReset ? (
                                  <div className="inline-flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        setConfirmResetClaimId(null);
                                        try {
                                          await onResetVipClaim(claim.id);
                                          onNotify(
                                            `${claim.tierName} Claim ကို Reset လုပ်ပြီးပါပြီ (ပြန် Claim နိုင်ပါပြီ)။`,
                                            'info',
                                          );
                                        } catch (err) {
                                          onNotify(
                                            err instanceof Error
                                              ? err.message
                                              : 'Failed to reset VIP claim',
                                            'error',
                                          );
                                        }
                                      }}
                                      className="px-2 py-1 rounded-lg bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                                    >
                                      Allow Re-claim
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmResetClaimId(null)}
                                      className="px-2 py-1 rounded-lg bg-stone-100 text-[#786446] text-[10px] font-bold cursor-pointer"
                                    >
                                      No
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmResetClaimId(claim.id)}
                                    className="px-2.5 py-1 rounded-lg bg-white border border-[#e8cfa0] text-[#786446] hover:text-red-600 text-[10px] font-bold cursor-pointer shrink-0"
                                  >
                                    Reset Claim
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* TAB: LUCKY SPIN WHEEL SETTINGS (RECHARGE TIERS, DAILY CAP & WEIGHTED ODDS) */}
            {activeTab === 'spinwheel' && (
              <div className="space-y-3">
                {/* Master Controls + Live Wheel Preview */}
                <div className="bg-white border border-[#f3e4c3] rounded-2xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-xs font-bold text-[#292012] flex items-center gap-1.5">
                        <Disc3 className="w-4 h-4 text-[#d97706]" />
                        <span>Lucky Spin Wheel (ကံစမ်းမဲဘီး) ထိန်းချုပ်ရန်</span>
                      </h3>
                      <p className="text-[11px] text-[#786446] mt-0.5">
                        Enable/Disable, ငွေသွင်း Tier (10k→1, 30k→3, 50k→5), Max Spins/Day (Default 5) နှင့် ဆု ၆ မျိုး (100 – 50,000 MMK) အလေးချိန် (%) များကို စီမံနိုင်ပါသည်။
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateSpinWheelSettings({
                            enabled: !safeSpinSettings.enabled,
                            guaranteedSegmentId: null,
                          });
                          onNotify(
                            safeSpinSettings.enabled
                              ? 'Lucky Spin Wheel ကို ယာယီပိတ်ထားပါပြီ။'
                              : 'Lucky Spin Wheel ကို ပြန်ဖွင့်ပြီးပါပြီ။',
                            'info',
                          );
                        }}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          safeSpinSettings.enabled
                            ? 'bg-emerald-50 border-emerald-200 text-[#15803d]'
                            : 'bg-stone-100 border-stone-200 text-stone-600'
                        }`}
                      >
                        {safeSpinSettings.enabled ? 'Active (ဖွင့်ထားသည်)' : 'Paused (ပိတ်ထားသည်)'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingSpinSegId(null);
                          setConfirmDeleteSpinSegId(null);
                          onUpdateSpinWheelSettings({
                            ...DEFAULT_SPIN_WHEEL_SETTINGS,
                            guaranteedSegmentId: null,
                          });
                          setSpinTitleInput(DEFAULT_SPIN_WHEEL_SETTINGS.title);
                          setSpinSubtitleInput(DEFAULT_SPIN_WHEEL_SETTINGS.subtitle);
                          setSpinDailyLimitInput(String(DEFAULT_SPIN_WHEEL_SETTINGS.dailyLimitPerUser ?? 0));
                          setSpinMaxPerDayInput(String(DEFAULT_SPIN_WHEEL_SETTINGS.maxSpinsPerDay ?? 5));
                          onNotify('Lucky Spin ကို Default (100–50,000 MMK · 10k=1, 30k=3, 50k=5 · Max 5/day) သို့ ပြန်သတ်မှတ်ပြီးပါပြီ။', 'info');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-[#786446] hover:text-[#292012] text-[11px] font-bold cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset Default</span>
                      </button>
                    </div>
                  </div>

                  {/* Live Preview + Weighted Odds Summary */}
                  <div className="grid grid-cols-1 sm:grid-cols-[156px_1fr] gap-3 items-center p-3 rounded-xl bg-[#fffaf0] border border-[#e8cfa0]">
                    <div className="flex justify-center">
                      <SpinWheelSvg segments={activeSpinSegments} size={148} mini />
                    </div>

                    <div className="space-y-2.5 min-w-0">
                      <div className="rounded-lg bg-white border border-[#f3e4c3] px-3 py-2 text-[11px] text-[#786446] space-y-1">
                        <div className="flex items-center gap-1.5 font-bold text-[#292012]">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>Server-Authoritative Weighted Odds</span>
                        </div>
                        <p>
                          Total Active Weight: <strong className="text-[#292012]">{totalSpinWeight}</strong> ·
                          ဆုအားလုံးကို ဆာဗာဘက်မှ Weight အချိုးအတိုင်းသာ ကျပန်းရွေးချယ်ပါသည် (Guaranteed/Force win override မရှိပါ)။
                        </p>
                        <p className="text-[10px]">
                          Asia/Yangon (MMT) ရက်စွဲအလိုက် ည ၁၂:၀၀ တွင် နေ့စဉ် Spin အကြိမ်အရေအတွက် အလိုအလျောက် ပြန်စပါသည်။
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setActiveTab('gameshub')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-[11px] font-bold cursor-pointer"
                        >
                          <Gamepad2 className="w-3.5 h-3.5" />
                          <span>Manage User Spins (Grant / Reset)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onResetSpinDailyLimits();
                            onNotify('ယနေ့ Customer Spin Limit အားလုံးကို Reset လုပ်ပြီးပါပြီ။', 'info');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e8cfa0] bg-white text-[11px] font-bold text-[#786446] hover:text-[#292012] cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset All Users Today</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Title, Subtitle & Daily Limit Form */}
                  <form onSubmit={handleSaveSpinGeneral} className="space-y-2.5 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-[#786446] mb-1">
                          Wheel Title
                        </label>
                        <input
                          type="text"
                          value={spinTitleInput}
                          onChange={(e) => setSpinTitleInput(e.target.value)}
                          placeholder="Lucky Spin Wheel"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#786446] mb-1">
                          Subtitle
                        </label>
                        <input
                          type="text"
                          value={spinSubtitleInput}
                          onChange={(e) => setSpinSubtitleInput(e.target.value)}
                          placeholder="ကံစမ်းမဲဘီးလှည့်ပြီး Wallet Bonus ရယူပါ"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#786446] mb-1">
                          Daily Spin Limit (0 = Unlimited)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={spinDailyLimitInput}
                          onChange={(e) => setSpinDailyLimitInput(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1">
                        {[
                          { label: 'Unlimited', value: '0' },
                          { label: '1/day', value: '1' },
                          { label: '2/day', value: '2' },
                          { label: '3/day', value: '3' },
                        ].map((preset) => (
                          <button
                            key={preset.value}
                            type="button"
                            onClick={() => setSpinDailyLimitInput(preset.value)}
                            className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                              spinDailyLimitInput === preset.value
                                ? 'bg-[#fef3c7] border-[#d97706] text-[#b45309]'
                                : 'bg-[#fffaf0] border-[#e8cfa0] text-[#786446]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            onResetSpinDailyLimits();
                            onNotify('ယနေ့ Customer Spin Limit အားလုံးကို Reset လုပ်ပြီးပါပြီ။', 'info');
                          }}
                          className="px-2 py-1 rounded-lg border border-[#e8cfa0] bg-white text-[10px] font-bold text-[#786446] hover:text-[#292012] cursor-pointer"
                        >
                          Reset Today&apos;s Spins
                        </button>
                      </div>

                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-xs font-bold cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Save Settings</span>
                      </button>
                    </div>
                  </form>
                </div>

                {/* Daily Recharge Spin Rules & Max Spins Per Day */}
                <div className="bg-white border border-[#f3e4c3] rounded-2xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-[#292012] flex items-center gap-1.5">
                        <WalletCards className="w-4 h-4 text-[#d97706] shrink-0" />
                        <span>Daily Recharge Spin Rules (ငွေသွင်းပမာဏအလိုက် လှည့်ခွင့်သတ်မှတ်ရန်)</span>
                      </h4>
                      <p className="text-[11px] text-[#786446] mt-0.5">
                        ယနေ့ အတည်ပြုပြီး (Approved) ငွေသွင်းမှုအလိုက် Customer ရရှိမည့် Spin အကြိမ်အရေအတွက်ကို သတ်မှတ်ပါ။ နေ့စဉ် ည ၁၂:၀၀ (MMT) တွင် အသစ်ပြန်စပါမည်။
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateSpinWheelSettings({
                            depositRulesEnabled: !spinDepositRulesEnabled,
                          });
                          onNotify(
                            spinDepositRulesEnabled
                              ? 'Daily Deposit Spin Rules ကို ပိတ်လိုက်ပါပြီ (Daily Spin Limit အတိုင်း လုပ်ဆောင်ပါမည်)။'
                              : 'Daily Deposit Spin Rules ကို ဖွင့်လိုက်ပါပြီ။',
                            'info',
                          );
                        }}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          spinDepositRulesEnabled
                            ? 'bg-emerald-50 border-emerald-200 text-[#15803d]'
                            : 'bg-stone-100 border-stone-200 text-stone-600'
                        }`}
                      >
                        {spinDepositRulesEnabled
                          ? 'Deposit Rules ON'
                          : 'Deposit Rules OFF'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingSpinRuleId(null);
                          onUpdateSpinWheelSettings({
                            depositRulesEnabled: true,
                            maxSpinsPerDay: 5,
                            depositRules: DEFAULT_SPIN_DEPOSIT_RULES,
                          });
                          onNotify(
                            'Daily Recharge Spin Rules များကို Default (10k→1, 30k→3, 50k→5) သို့ ပြန်သတ်မှတ်ပြီးပါပြီ။',
                            'info',
                          );
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-[#786446] hover:text-[#292012] text-[11px] font-bold cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset Rules</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setAddSpinRuleOpen((v) => !v)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#f59e0b] to-[#d97706] text-white text-[11px] font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{addSpinRuleOpen ? 'Close Form' : 'Add Rule'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Max Spins Per Day Control */}
                  <div className="p-3 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-[#292012]">
                          Max Spins Per Day (တစ်နေ့တာ အများဆုံး လှည့်ခွင့်အကြိမ်အရေအတွက်)
                        </div>
                        <div className="text-[10px] text-[#786446]">
                          0 ထားပါက Rule ထဲကအကြိမ်အတိုင်း အကန့်အသတ်မရှိ ပေးမည် · နံပါတ်ထည့်ပါက တစ်နေ့လျှင် ထိုအကြိမ်ထက် ပိုမပေးပါ။
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={spinMaxPerDayInput}
                          onChange={(e) => setSpinMaxPerDayInput(e.target.value)}
                          aria-label="Max Spins Per Day"
                          className="w-20 px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                        />
                        <button
                          type="button"
                          onClick={handleSaveMaxSpinsPerDay}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-[11px] font-bold cursor-pointer"
                        >
                          <Save className="w-3 h-3" />
                          <span>Save Cap</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      {[
                        { label: 'Rule Max (0)', val: '0' },
                        { label: '1 / day', val: '1' },
                        { label: '3 / day', val: '3' },
                        { label: '5 / day', val: '5' },
                        { label: '10 / day', val: '10' },
                      ].map((preset) => (
                        <button
                          key={preset.val}
                          type="button"
                          onClick={() => {
                            setSpinMaxPerDayInput(preset.val);
                            onUpdateSpinWheelSettings({
                              maxSpinsPerDay: Number(preset.val),
                            });
                            onNotify(
                              preset.val === '0'
                                ? 'Max Spins Per Day ကို Rule Max သို့ ပြောင်းလဲပြီးပါပြီ။'
                                : `Max Spins Per Day ကို ${preset.val} ကြိမ် သတ်မှတ်ပြီးပါပြီ။`,
                              'success',
                            );
                          }}
                          className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                            spinMaxPerDayInput === preset.val
                              ? 'bg-[#fef3c7] border-[#d97706] text-[#b45309]'
                              : 'bg-white border-[#e8cfa0] text-[#786446]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* + Add New Daily Deposit Spin Rule Form */}
                  {addSpinRuleOpen && (
                    <form
                      onSubmit={handleAddSpinDepositRule}
                      className="p-3 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] space-y-2.5"
                    >
                      <div className="text-xs font-bold text-[#292012]">
                        + Add Daily Recharge Spin Rule (ငွေသွင်း Rule အသစ်ထည့်ရန်)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Minimum Daily Deposit (MMK)
                          </label>
                          <input
                            type="number"
                            min={1}
                            step="any"
                            value={newRuleMinDepositInput}
                            onChange={(e) => setNewRuleMinDepositInput(e.target.value)}
                            placeholder="ဥပမာ 10000"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Spin Count / Chances (လှည့်ခွင့်အကြိမ်)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={newRuleSpinsInput}
                            onChange={(e) => setNewRuleSpinsInput(e.target.value)}
                            placeholder="ဥပမာ 1"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <label className="flex items-center gap-2 text-xs font-medium text-[#292012] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newRuleEnabled}
                            onChange={(e) => setNewRuleEnabled(e.target.checked)}
                            className="w-4 h-4 accent-[#d97706]"
                          />
                          <span>Active Rule</span>
                        </label>
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-xs font-bold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Save Rule</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Existing Deposit Rules List */}
                  {safeSpinDepositRules.length === 0 ? (
                    <div className="rounded-xl bg-[#fffaf0] border border-dashed border-[#e8cfa0] p-4 text-center text-[11px] text-[#786446]">
                      Daily Recharge Spin Rule မရှိသေးပါ။ Add Rule နှိပ်၍ ငွေသွင်းပမာဏနှင့် လှည့်ခွင့်အကြိမ် သတ်မှတ်ပါ။
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {safeSpinDepositRules.map((rule) => {
                        const isRuleEditing = editingSpinRuleId === rule.id;
                        const isRuleActive = rule.enabled !== false;
                        const maxCap = Math.max(
                          0,
                          Math.floor(Number(safeSpinSettings.maxSpinsPerDay) || 0),
                        );
                        const isCapped = maxCap > 0 && rule.spinCount > maxCap;

                        return (
                          <div
                            key={rule.id}
                            className={`rounded-xl border p-2.5 space-y-2 ${
                              isRuleActive
                                ? 'bg-[#fffaf0] border-[#e8cfa0]'
                                : 'bg-stone-50 border-stone-200 opacity-75'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-[#292012]">
                                  <span className="font-mono-num">
                                    {formatMmk(rule.minDailyDepositMmk)}
                                  </span>
                                  <span className="text-[#9c8665]">နှင့်အထက် သွင်းလျှင် →</span>
                                  <span className="font-mono-num text-[#d97706]">
                                    Spin {rule.spinCount} ကြိမ်
                                  </span>
                                  {isCapped && (
                                    <span className="text-[10px] font-semibold text-amber-700">
                                      (Cap: {maxCap}/day)
                                    </span>
                                  )}
                                  {!isRuleActive && (
                                    <span className="text-[10px] font-bold text-red-600">
                                      (Paused)
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextRules = safeSpinDepositRules.map((r) =>
                                      r.id === rule.id
                                        ? { ...r, enabled: !isRuleActive }
                                        : r,
                                    );
                                    onUpdateSpinWheelSettings({ depositRules: nextRules });
                                  }}
                                  className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                                    isRuleActive
                                      ? 'bg-emerald-50 border-emerald-200 text-[#15803d]'
                                      : 'bg-white border-stone-200 text-stone-600'
                                  }`}
                                >
                                  {isRuleActive ? 'Active' : 'Paused'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    isRuleEditing
                                      ? setEditingSpinRuleId(null)
                                      : startEditSpinRule(rule)
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-[#fef3c7] text-[#b45309] text-[10px] font-bold cursor-pointer"
                                >
                                  {isRuleEditing ? 'Close' : 'Edit'}
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete rule ${rule.minDailyDepositMmk}`}
                                  onClick={() => {
                                    if (editingSpinRuleId === rule.id) {
                                      setEditingSpinRuleId(null);
                                    }
                                    onUpdateSpinWheelSettings({
                                      depositRules: safeSpinDepositRules.filter(
                                        (r) => r.id !== rule.id,
                                      ),
                                    });
                                    onNotify('Spin Deposit Rule ကို ဖျက်ပြီးပါပြီ။', 'info');
                                  }}
                                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c8665] hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {isRuleEditing && (
                              <div className="pt-2 border-t border-[#e8cfa0] space-y-2">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                      Minimum Daily Deposit (MMK)
                                    </label>
                                    <input
                                      type="number"
                                      min={1}
                                      step="any"
                                      value={editRuleMinDepositInput}
                                      onChange={(e) =>
                                        setEditRuleMinDepositInput(e.target.value)
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                      Spin Count / Chances (ကြိမ်)
                                    </label>
                                    <input
                                      type="number"
                                      min={1}
                                      max={100}
                                      value={editRuleSpinsInput}
                                      onChange={(e) => setEditRuleSpinsInput(e.target.value)}
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                                    />
                                  </div>
                                </div>
                                <div className="flex items-center justify-between pt-1">
                                  <label className="flex items-center gap-2 text-xs font-medium text-[#292012] cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={editRuleEnabled}
                                      onChange={(e) => setEditRuleEnabled(e.target.checked)}
                                      className="w-4 h-4 accent-[#d97706]"
                                    />
                                    <span>Active Rule</span>
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveSpinRuleEdit(rule.id)}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-xs font-bold cursor-pointer"
                                  >
                                    <Save className="w-3.5 h-3.5" />
                                    <span>Save Rule</span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Add Segment Header & Form */}
                <div className="bg-white border border-[#f3e4c3] rounded-2xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold text-[#292012]">
                        Lucky Spin Wheel Slots / Prizes ({safeSpinSegments.length})
                      </h4>
                      <p className="text-[11px] text-[#786446]">
                        Default ဆု ၆ မျိုး: 100, 500, 1,000, 5,000, 10,000, 50,000 MMK · Weight ကြီးလေ ကျနိုင်ခြေများလေ ဖြစ်ပြီး Weight 0% ထားပါက မကျပါ။
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAddSpinSegOpen((v) => !v)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#f59e0b] to-[#d97706] text-white text-[11px] font-bold cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{addSpinSegOpen ? 'Close Form' : 'Add Slot'}</span>
                    </button>
                  </div>

                  {addSpinSegOpen && (
                    <form
                      onSubmit={handleAddSpinSegment}
                      className="p-3 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Prize Label (ဥပမာ 100 MMK)
                          </label>
                          <input
                            type="text"
                            value={newSpinLabel}
                            onChange={(e) => setNewSpinLabel(e.target.value)}
                            placeholder="100 MMK"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Wallet Bonus Amount (MMK)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={newSpinBonusMmk}
                            onChange={(e) => setNewSpinBonusMmk(e.target.value)}
                            placeholder="100"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#786446] mb-1">
                            Win Weight / Probability (%)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={1000}
                            step="any"
                            value={newSpinWeight}
                            onChange={(e) => setNewSpinWeight(e.target.value)}
                            placeholder="0"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                          />
                        </div>
                      </div>

                      <SpinColorPalettePicker
                        value={newSpinColor}
                        onChange={setNewSpinColor}
                      />

                      <div className="flex items-center justify-between pt-1">
                        <label className="flex items-center gap-2 text-xs font-medium text-[#292012] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newSpinEnabled}
                            onChange={(e) => setNewSpinEnabled(e.target.checked)}
                            className="w-4 h-4 accent-[#d97706]"
                          />
                          <span>Active (ဘီးပေါ်တွင် ပြသမည်)</span>
                        </label>
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-xs font-bold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Save Slot</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Existing Segments List */}
                <div className="space-y-2">
                  {safeSpinSegments.map((seg, idx) => {
                    const isEditing = editingSpinSegId === seg.id;
                    const isConfirmDelete = confirmDeleteSpinSegId === seg.id;
                    const isActive = seg.enabled !== false;
                    const weightVal = Math.max(0, Number(seg.weight) || 0);
                    const pctDisplay =
                      totalSpinWeight > 0 && isActive
                        ? Math.round((weightVal / totalSpinWeight) * 1000) / 10
                        : 0;

                    return (
                      <div
                        key={seg.id}
                        className={`bg-white border rounded-2xl p-3 space-y-2.5 ${
                          isActive
                            ? 'border-[#f3e4c3]'
                            : 'border-red-200/70 opacity-75'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-9 h-9 rounded-xl border border-black/15 shrink-0 flex items-center justify-center text-white text-xs font-extrabold shadow-xs"
                              style={{ backgroundColor: sanitizeHexColor(seg.color) }}
                            >
                              #{idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-bold text-[#292012]">
                                  {seg.label}
                                </span>
                                <span className="font-mono-num text-[11px] font-bold text-[#15803d]">
                                  +{formatMmk(seg.bonusAmountMmk)}
                                </span>
                                {!isActive && (
                                  <span className="text-[10px] font-bold text-red-600">
                                    · Paused
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#786446] font-mono-num mt-0.5">
                                Weight: <strong className="text-[#292012]">{weightVal}</strong>
                                {isActive && (
                                  <span> · Chance: {pctDisplay}%</span>
                                )}
                                {weightVal === 0 && (
                                  <span className="text-red-600 font-semibold">
                                    {' '}
                                    (Never Drops)
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                const nextSegments = safeSpinSegments.map((item) =>
                                  item.id === seg.id
                                    ? { ...item, enabled: !isActive }
                                    : item,
                                );
                                onUpdateSpinWheelSettings({
                                  segments: nextSegments,
                                  guaranteedSegmentId: null,
                                });
                              }}
                              className={`px-2 py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer ${
                                isActive
                                  ? 'bg-emerald-50 border-emerald-200 text-[#15803d]'
                                  : 'bg-stone-100 border-stone-200 text-stone-600'
                              }`}
                            >
                              {isActive ? 'Active' : 'Paused'}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                isEditing
                                  ? setEditingSpinSegId(null)
                                  : startEditSpinSegment(seg)
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-[#fef3c7] text-[#b45309] text-[10px] font-bold cursor-pointer"
                            >
                              {isEditing ? 'Close' : 'Edit'}
                            </button>

                            {safeSpinSegments.length > 2 &&
                              (isConfirmDelete ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (editingSpinSegId === seg.id) {
                                        setEditingSpinSegId(null);
                                      }
                                      setConfirmDeleteSpinSegId(null);
                                      onUpdateSpinWheelSettings({
                                        segments: safeSpinSegments.filter(
                                          (item) => item.id !== seg.id,
                                        ),
                                        guaranteedSegmentId: null,
                                      });
                                      onNotify(`${seg.label} ကို ဖျက်ပြီးပါပြီ။`, 'info');
                                    }}
                                    className="px-2 py-1.5 rounded-lg bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteSpinSegId(null)}
                                    className="px-2 py-1.5 rounded-lg bg-stone-100 text-[#786446] text-[10px] font-bold cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  aria-label={`Delete ${seg.label}`}
                                  onClick={() => setConfirmDeleteSpinSegId(seg.id)}
                                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c8665] hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ))}
                          </div>
                        </div>

                        {isEditing && (
                          <div className="pt-2.5 border-t border-[#f3e4c3] space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <div>
                                <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                  Prize Label
                                </label>
                                <input
                                  type="text"
                                  value={editSpinLabel}
                                  onChange={(e) => setEditSpinLabel(e.target.value)}
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                  Wallet Bonus (MMK)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  value={editSpinBonusMmk}
                                  onChange={(e) => setEditSpinBonusMmk(e.target.value)}
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-[#786446] mb-1">
                                  Win Weight (%)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  max={1000}
                                  step="any"
                                  value={editSpinWeight}
                                  onChange={(e) => setEditSpinWeight(e.target.value)}
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                                />
                              </div>
                            </div>

                            <SpinColorPalettePicker
                              value={editSpinColor}
                              onChange={setEditSpinColor}
                            />

                            <div className="flex items-center justify-between pt-1">
                              <label className="flex items-center gap-2 text-xs font-medium text-[#292012] cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={editSpinEnabled}
                                  onChange={(e) => setEditSpinEnabled(e.target.checked)}
                                  className="w-4 h-4 accent-[#d97706]"
                                />
                                <span>Active</span>
                              </label>
                              <button
                                type="button"
                                onClick={() => handleSaveSpinSegmentEdit(seg.id)}
                                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-xs font-bold cursor-pointer"
                              >
                                <Save className="w-3.5 h-3.5" />
                                <span>Save Slot</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB: SEASONAL DECORATION & EFFECT MANAGER */}
            {activeTab === 'seasonal' && (
              <Suspense
                fallback={
                  <div className="py-10 text-center text-xs text-[var(--ink-muted)]">
                    Loading Seasonal FX panel...
                  </div>
                }
              >
                <SeasonalManagerPanel
                  seasonalManager={shopSettings?.seasonalManager}
                  onSave={(nextSeasonalManager) =>
                    onUpdateShopSettings({ seasonalManager: nextSeasonalManager })
                  }
                  onNotify={onNotify}
                />
              </Suspense>
            )}

            {/* TAB: CUSTOMER PRESET AVATARS MANAGER */}
            {activeTab === 'avatars' && (
              <AdminAvatarManagerPanel
                avatarPresets={shopSettings?.avatarPresets}
                onSaveCollection={async (nextPresets) => {
                  if (onSaveAvatarPresets) {
                    await onSaveAvatarPresets(nextPresets);
                  } else {
                    onUpdateShopSettings({ avatarPresets: nextPresets });
                  }
                }}
                onNotify={onNotify}
              />
            )}

            {/* TAB: REFERRAL CODE & LINK SYSTEM MANAGER */}
            {activeTab === 'referrals' && (
              <AdminReferralManagerPanel
                settings={shopSettings?.referralSettings}
                referrals={adminReferrals}
                topReferrers={adminTopReferrers}
                onSaveSettings={async (next) => {
                  if (onSaveReferralSettings) {
                    return onSaveReferralSettings(next);
                  }
                  onUpdateShopSettings({ referralSettings: next });
                  return { ok: true };
                }}
                onRefresh={() => onRefreshCloud?.()}
                onNotify={onNotify}
              />
            )}

            {activeTab === 'giftcodes' && (
              <Suspense
                fallback={
                  <div className="py-10 text-center text-xs text-[var(--ink-muted)]">
                    Loading Gift Codes manager...
                  </div>
                }
              >
                {onListGiftCodes &&
                onCreateGiftCode &&
                onUpdateGiftCode &&
                onToggleGiftCode &&
                onDeleteGiftCode &&
                onFetchGiftCodeRedemptions ? (
                  <AdminGiftCodesPanel
                    onListCodes={onListGiftCodes}
                    onCreateCode={onCreateGiftCode}
                    onUpdateCode={onUpdateGiftCode}
                    onToggleCode={onToggleGiftCode}
                    onDeleteCode={onDeleteGiftCode}
                    onFetchRedemptions={onFetchGiftCodeRedemptions}
                    onNotify={onNotify}
                  />
                ) : (
                  <div className="py-8 text-center text-xs text-[var(--ink-muted)]">
                    Gift Codes manager is unavailable.
                  </div>
                )}
              </Suspense>
            )}

            {activeTab === 'gameshub' && (
              <Suspense
                fallback={
                  <div className="py-10 text-center text-xs text-[var(--ink-muted)]">
                    Loading Games Hub controls...
                  </div>
                }
              >
                <AdminGamesHubPanel
                  settings={shopSettings?.gamesHubSettings}
                  onSaveSettings={(next) => {
                    onUpdateShopSettings({ gamesHubSettings: next });
                  }}
                  onFetchSpinChancesOverview={onFetchSpinChancesOverview}
                  onAdjustSpinChance={onAdjustSpinChance}
                  onResetUserSpinsToday={onResetUserSpinsToday}
                  onOpenLuckySpinTab={() => setActiveTab('spinwheel')}
                  onNotify={onNotify}
                />
              </Suspense>
            )}

            {/* TAB 6: STORE THEME, SHOP LOGO, NAME, BIO & ADMIN PIN SECURITY */}
            {activeTab === 'shop' && (
              <div className="space-y-3.5">
                {/* Quick Shortcut to Seasonal Decoration & Effect Manager */}
                <div className="bg-[#fffaf0] border border-[#e8cfa0] rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#292012]">
                      <Sparkles className="w-4 h-4 text-[#d97706] shrink-0" />
                      <span>Seasonal Decoration &amp; Effect Manager</span>
                    </div>
                    <p className="text-[11px] text-[#786446] mt-0.5">
                      Christmas, Thingyan, Thadingyut, New Year နှင့် Custom Event ပုံများ + Effect များကို စီမံရန်
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('seasonal')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#d97706] hover:brightness-95 text-white text-[11px] font-bold cursor-pointer shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Open Seasonal FX</span>
                  </button>
                </div>

                {/* Store Theme / 10 Premium Luxury Luminous Themes */}
                {(() => {
                  const activeThemeHex = normalizeStoreThemeHex(shopBgColorInput);
                  const isDefaultClassic = activeThemeHex === DEFAULT_CLASSIC_THEME_HEX;
                  const activeLuxuryOption = getStoreThemeOption(activeThemeHex);

                  return (
                    <section className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <Palette className="w-4 h-4 text-[var(--theme-accent-text)] shrink-0" />
                            <h3 className="text-xs font-bold text-[var(--ink-main)]">
                              Store Theme / 10 Premium Luxury Color Themes
                            </h3>
                          </div>
                          <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                            နှိပ်ရုံဖြင့် ဆိုင်တစ်ခုလုံး၏ Luxury Gradient Background, Glassmorphism Cards,
                            Neon Glow နှင့် Button Accent များ တစ်ပြိုင်နက် ပြောင်းလဲပါမည်။
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-soft)]">
                            <span
                              style={{
                                backgroundColor: activeThemeHex,
                                backgroundImage: activeLuxuryOption?.accentGradient,
                              }}
                              className="w-3.5 h-3.5 rounded border border-white/25 shrink-0"
                            />
                            <span className="text-[11px] font-bold text-[var(--ink-main)]">
                              {getStoreThemeDisplayName(activeThemeHex)}
                            </span>
                            <span className="font-mono-num text-[10px] font-semibold text-[var(--ink-muted)]">
                              {activeThemeHex}
                            </span>
                          </div>

                          {!isDefaultClassic && (
                            <button
                              type="button"
                              onClick={() => {
                                setShopBgColorInput(DEFAULT_CLASSIC_THEME_HEX);
                                onUpdateShopSettings({ bgColor: DEFAULT_CLASSIC_THEME_HEX });
                                onNotify(
                                  'Store Theme ကို Default (Warm Cream) သို့ ပြန်လည်သတ်မှတ်ပြီးပါပြီ။',
                                  'info',
                                );
                              }}
                              className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[10px] font-bold text-[var(--ink-main)] hover:brightness-95 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Default</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {LUXURY_THEME_PALETTE.map((theme, idx) => {
                          const active = activeThemeHex === theme.color.toUpperCase();
                          return (
                            <button
                              key={theme.id}
                              type="button"
                              onClick={() => {
                                setShopBgColorInput(theme.color);
                                onUpdateShopSettings({ bgColor: theme.color });
                                onNotify(
                                  `Store Theme ကို Theme ${idx + 1}: ${theme.label} သို့ ပြောင်းလဲပြီးပါပြီ။`,
                                  'success',
                                );
                              }}
                              style={{
                                backgroundImage: theme.bgGradient,
                                borderColor: active ? theme.color : theme.cardBorder,
                                boxShadow: active
                                  ? `${theme.accentGlowShadow}, 0 0 0 1px ${theme.color}`
                                  : theme.glowShadow,
                              }}
                              className="min-h-[58px] p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-3 hover:brightness-110 active:scale-[0.99]"
                            >
                              <span
                                style={{
                                  backgroundImage: theme.accentGradient,
                                  boxShadow: theme.accentGlowShadow,
                                  color: theme.accentInk,
                                }}
                                className="w-9 h-9 rounded-lg border border-white/25 shrink-0 flex items-center justify-center font-mono-num text-xs font-extrabold"
                              >
                                {active ? (
                                  <Check className="w-4 h-4 stroke-[3]" />
                                ) : (
                                  <span>{idx + 1}</span>
                                )}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-extrabold text-white truncate leading-tight">
                                    {idx + 1}. {theme.label}
                                  </span>
                                  {active && (
                                    <span
                                      style={{ color: theme.accentText }}
                                      className="text-[10px] font-extrabold uppercase tracking-wider shrink-0"
                                    >
                                      Active
                                    </span>
                                  )}
                                </div>
                                <div
                                  style={{ color: theme.accentText }}
                                  className="flex items-center gap-1.5 text-[10px] font-medium truncate mt-0.5"
                                >
                                  <span className="font-mono-num font-bold">{theme.color}</span>
                                  <span>→</span>
                                  <span className="font-mono-num font-bold">{theme.accentEnd}</span>
                                  <span className="text-white/60">·</span>
                                  <span className="truncate text-white/85">{theme.myanmarLabel}</span>
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  );
                })()}

                <form
                  onSubmit={handleSaveShopInfo}
                  className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-4 space-y-3.5"
                >
                  <div>
                    <h3 className="text-xs font-bold text-[var(--ink-main)]">
                      Shop Logo, Name &amp; Bio Editor (ဆိုင် Logo နှင့် အချက်အလက်များ)
                    </h3>
                    <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                      သိမ်းဆည်းပြီးသည်နှင့် Top Header Logo, Home Storefront နှင့် Cloud တွင်
                      ချက်ချင်းပြောင်းလဲသွားပါမည်။
                    </p>
                  </div>

                  {/* Shop Logo Image Upload */}
                  <div className="p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-xl bg-[var(--theme-accent-bg)] p-0.5 shrink-0">
                        <div className="w-full h-full rounded-[10px] bg-white flex items-center justify-center overflow-hidden text-[var(--theme-accent-text)] font-extrabold text-sm">
                          {shopLogoInput ? (
                            <img
                              src={shopLogoInput}
                              alt="Shop logo preview"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span>YY</span>
                          )}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--ink-main)]">
                          Shop Brand Logo (Top Header)
                        </div>
                        <div className="text-[11px] text-[var(--ink-muted)]">
                          {shopLogoInput
                            ? 'Custom logo uploaded (128×128 compressed)'
                            : 'Default YY badge active · Upload PNG/JPG'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <label className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--bg-pill)] text-[var(--bg-pill-ink)] hover:brightness-95 text-[11px] font-bold cursor-pointer">
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>{isUploadingLogo ? 'Uploading...' : 'Upload Logo'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={isUploadingLogo}
                          className="hidden"
                          onChange={(e) => {
                            void handleShopLogoUpload(e.target.files?.[0]);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {shopLogoInput && (
                        <button
                          type="button"
                          onClick={() => {
                            setShopLogoInput('');
                            onUpdateShopSettings({ shopLogo: undefined });
                            onNotify('Shop Logo ကို မူလ YY Badge သို့ ပြန်ပြောင်းပြီးပါပြီ။', 'info');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-red-200 text-red-700 hover:bg-red-50 text-[11px] font-bold cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="shop-name-input"
                      className="block text-[11px] font-bold text-[var(--ink-muted)] mb-1"
                    >
                      Shop Name (ဆိုင်နာမည်)
                    </label>
                    <input
                      id="shop-name-input"
                      type="text"
                      value={shopNameInput}
                      onChange={(e) => setShopNameInput(e.target.value)}
                      placeholder="Yan Yan Gaming Shop"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs font-bold text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="shop-tagline-input"
                      className="block text-[11px] font-bold text-[var(--ink-muted)] mb-1"
                    >
                      Header Tagline (ခေါင်းစဉ်ခွဲ)
                    </label>
                    <input
                      id="shop-tagline-input"
                      type="text"
                      value={shopTaglineInput}
                      onChange={(e) => setShopTaglineInput(e.target.value)}
                      placeholder="Game Top-Up Store"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="shop-bio-input"
                      className="block text-[11px] font-bold text-[var(--ink-muted)] mb-1"
                    >
                      Shop Bio / Subtitle (ဆိုင် Bio)
                    </label>
                    <textarea
                      id="shop-bio-input"
                      rows={3}
                      value={shopBioInput}
                      onChange={(e) => setShopBioInput(e.target.value)}
                      placeholder="Instant Delivery · 24/7 MMK Top-Up"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)] resize-none"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full h-11 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm hover:brightness-95 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>Save Shop Info</span>
                  </button>
                </form>

                {/* Customer Support & Contact Editor */}
                <form
                  onSubmit={handleSaveSupportContact}
                  className="bg-white border border-[#f3e4c3] rounded-2xl p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Headphones className="w-4 h-4 text-[#d97706] shrink-0" />
                        <h3 className="text-xs font-bold text-[#292012]">
                          Customer Support &amp; Contact Editor (ဆက်သွယ်ရန် ဖုန်း / Viber / Facebook)
                        </h3>
                      </div>
                      <p className="text-[11px] text-[#786446] mt-0.5">
                        Account နှင့် Support Modal ထဲမှ ဆက်သွယ်ရန် ဖုန်းနံပါတ်၊ Viber နှင့် Facebook Page Link များကို ပြင်ဆင်နိုင်ပါသည်။
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetSupportDefaults}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-[11px] font-bold text-[#786446] hover:text-[#292012] cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Default</span>
                    </button>
                  </div>

                  {/* Phone Hotline */}
                  <div className="p-3 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#292012]">
                        <Phone className="w-3.5 h-3.5 text-[#d97706]" />
                        <span>Phone Hotline (Copy &amp; Call)</span>
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#786446] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={supportPhoneEnabled}
                          onChange={(e) => setSupportPhoneEnabled(e.target.checked)}
                          className="w-3.5 h-3.5 accent-[#d97706]"
                        />
                        <span>Show</span>
                      </label>
                    </div>
                    <input
                      type="text"
                      value={supportPhoneInput}
                      onChange={(e) => setSupportPhoneInput(e.target.value)}
                      placeholder="09679445088"
                      className="w-full px-3 py-2 rounded-lg bg-white border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                    />
                  </div>

                  {/* Viber Support */}
                  <div className="p-3 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#292012]">
                        <MessageCircle className="w-3.5 h-3.5 text-purple-700" />
                        <span>Viber Support (ဖုန်းနံပါတ် သို့မဟုတ် Viber Link)</span>
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#786446] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={supportViberEnabled}
                          onChange={(e) => setSupportViberEnabled(e.target.checked)}
                          className="w-3.5 h-3.5 accent-[#d97706]"
                        />
                        <span>Show</span>
                      </label>
                    </div>
                    <input
                      type="text"
                      value={supportViberInput}
                      onChange={(e) => setSupportViberInput(e.target.value)}
                      placeholder="09679445088 or viber://chat?number=+959..."
                      className="w-full px-3 py-2 rounded-lg bg-white border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                    />
                  </div>

                  {/* Facebook Page */}
                  <div className="p-3 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#292012]">
                        <span className="w-4 h-4 rounded bg-blue-600 text-white text-[10px] font-extrabold inline-flex items-center justify-center">
                          f
                        </span>
                        <span>Facebook Page</span>
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#786446] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={supportFbEnabled}
                          onChange={(e) => setSupportFbEnabled(e.target.checked)}
                          className="w-3.5 h-3.5 accent-[#d97706]"
                        />
                        <span>Show</span>
                      </label>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-[#786446] mb-1">
                          Page Name (ပြသမည့်နာမည်)
                        </label>
                        <input
                          type="text"
                          value={supportFbLabelInput}
                          onChange={(e) => setSupportFbLabelInput(e.target.value)}
                          placeholder="Yan Yan Gaming Shop"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#786446] mb-1">
                          Page URL Link
                        </label>
                        <input
                          type="text"
                          value={supportFbUrlInput}
                          onChange={(e) => setSupportFbUrlInput(e.target.value)}
                          placeholder="https://www.facebook.com/..."
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Support Hours Label */}
                  <div>
                    <label
                      htmlFor="support-hours-input"
                      className="block text-[11px] font-bold text-[#786446] mb-1"
                    >
                      Service Hours / Availability Note
                    </label>
                    <input
                      id="support-hours-input"
                      type="text"
                      value={supportHoursInput}
                      onChange={(e) => setSupportHoursInput(e.target.value)}
                      placeholder="24/7 Instant & Fast Service"
                      className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                    />
                  </div>

                  {/* Extra Support Channels */}
                  <div className="p-3 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] space-y-2.5">
                    <div className="text-[11px] font-bold text-[#292012]">
                      Extra Support Channels (Telegram / Messenger / Line — Optional)
                    </div>

                    {extraChannels.length > 0 && (
                      <div className="space-y-1.5">
                        {extraChannels.map((ch) => {
                          const enabled = ch.enabled !== false;
                          return (
                            <div
                              key={ch.id}
                              className="flex items-center justify-between gap-2 bg-white border border-[#f3e4c3] rounded-xl px-3 py-2"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-[#292012] truncate">
                                  {ch.label} · {ch.value}
                                </div>
                                {ch.url && (
                                  <div className="text-[10px] text-[#786446] truncate">
                                    {ch.url}
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = extraChannels.map((item) =>
                                      item.id === ch.id
                                        ? { ...item, enabled: !enabled }
                                        : item,
                                    );
                                    setExtraChannels(next);
                                  }}
                                  className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                                    enabled
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                      : 'bg-[#fffaf0] border-[#e8cfa0] text-[#786446]'
                                  }`}
                                >
                                  {enabled ? 'Active' : 'Hidden'}
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Remove ${ch.label}`}
                                  onClick={() =>
                                    setExtraChannels((prev) =>
                                      prev.filter((item) => item.id !== ch.id),
                                    )
                                  }
                                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c8665] hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                      <input
                        type="text"
                        value={newChannelLabel}
                        onChange={(e) => setNewChannelLabel(e.target.value)}
                        placeholder="Label (e.g. Telegram)"
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none"
                      />
                      <input
                        type="text"
                        value={newChannelValue}
                        onChange={(e) => setNewChannelValue(e.target.value)}
                        placeholder="Handle / Phone"
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none"
                      />
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={newChannelUrl}
                          onChange={(e) => setNewChannelUrl(e.target.value)}
                          placeholder="https://t.me/..."
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleAddExtraSupportChannel}
                          className="px-2.5 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full h-11 rounded-xl bg-gradient-to-r from-[#f59e0b] to-[#d97706] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm hover:brightness-105 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>Save Customer Support &amp; Contact</span>
                  </button>
                </form>

                {/* Change Admin PIN / Password Section */}
                <form
                  ref={pinSectionRef}
                  id="change-admin-pin-section"
                  onSubmit={handleChangeAdminPin}
                  className="bg-white border border-[#f3e4c3] rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <KeyRound className="w-4 h-4 text-[#d97706] shrink-0" />
                        <h3 className="text-xs font-bold text-[#292012]">
                          Change Admin PIN / Password (လျှို့ဝှက်နံပါတ် ပြောင်းလဲရန်)
                        </h3>
                      </div>
                      <p className="text-[11px] text-[#786446] mt-0.5">
                        4-digit PIN သို့မဟုတ် စိတ်ကြိုက် Password (အနည်းဆုံး ၄ လုံး) သတ်မှတ်နိုင်ပြီး
                        နောက်အကြိမ် Admin ဝင်ရောက်မှုတိုင်းတွင် အသုံးပြုပါမည်။
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowPinFields((prev) => !prev)}
                      aria-label={showPinFields ? 'Hide PIN inputs' : 'Show PIN inputs'}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-[11px] font-bold text-[#786446] hover:text-[#292012] cursor-pointer shrink-0"
                    >
                      {showPinFields ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>Hide</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <span>Show</span>
                        </>
                      )}
                    </button>
                  </div>

                  {pinFormError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 font-medium"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{pinFormError}</span>
                    </div>
                  )}

                  {pinFormSuccess && (
                    <div
                      role="status"
                      className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-[#15803d] font-bold"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{pinFormSuccess}</span>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="current-admin-pin"
                      className="block text-[11px] font-bold text-[#786446] mb-1"
                    >
                      Current Admin PIN / Password (လက်ရှိ PIN)
                    </label>
                    <input
                      id="current-admin-pin"
                      type={showPinFields ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={currentPinInput}
                      onChange={(e) => {
                        setCurrentPinInput(e.target.value);
                        if (pinFormError) setPinFormError('');
                        if (pinFormSuccess) setPinFormSuccess('');
                      }}
                      placeholder="Enter current PIN or password"
                      className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="new-admin-pin"
                        className="block text-[11px] font-bold text-[#786446] mb-1"
                      >
                        New Admin PIN / Password (အသစ် · 4+ chars)
                      </label>
                      <input
                        id="new-admin-pin"
                        type={showPinFields ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={newPinInput}
                        onChange={(e) => {
                          setNewPinInput(e.target.value);
                          if (pinFormError) setPinFormError('');
                          if (pinFormSuccess) setPinFormSuccess('');
                        }}
                        placeholder="e.g. 5678 or custom pass"
                        className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="confirm-admin-pin"
                        className="block text-[11px] font-bold text-[#786446] mb-1"
                      >
                        Confirm New PIN / Password (ထပ်မံအတည်ပြုရန်)
                      </label>
                      <input
                        id="confirm-admin-pin"
                        type={showPinFields ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPinInput}
                        onChange={(e) => {
                          setConfirmPinInput(e.target.value);
                          if (pinFormError) setPinFormError('');
                          if (pinFormSuccess) setPinFormSuccess('');
                        }}
                        placeholder="Re-enter new PIN or password"
                        className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isUpdatingPin}
                    className="w-full h-11 rounded-xl bg-[#292012] text-[#fef3c7] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#3f311c] cursor-pointer disabled:opacity-60"
                  >
                    <KeyRound className="w-4 h-4 text-[#fbbf24]" />
                    <span>
                      {isUpdatingPin ? 'Updating...' : 'Update Admin PIN / Password'}
                    </span>
                  </button>
                </form>

                {/* Cloud Persistence & Supabase Configuration Guide (Owner Only) */}
                <div className="bg-white border border-[#f3e4c3] rounded-2xl p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          isSupabaseConfigured
                            ? 'bg-emerald-50 text-[#15803d] border border-emerald-200'
                            : 'bg-[#fffaf0] text-[#b45309] border border-[#e8cfa0]'
                        }`}
                      >
                        {isSupabaseConfigured ? (
                          <Cloud className="w-4 h-4" />
                        ) : (
                          <CloudOff className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-xs font-bold text-[#292012]">
                          {isSupabaseConfigured
                            ? 'Supabase Cloud Connected'
                            : 'Local Fallback Mode (Cloud Not Configured)'}
                        </h3>
                        <p className="text-[11px] text-[#786446] truncate">
                          {isSupabaseConfigured
                            ? 'Shared orders, recharges, settings & receipt Storage active'
                            : 'Using browser storage until Supabase env variables are added'}
                        </p>
                      </div>
                    </div>

                    {isSupabaseConfigured && onRefreshCloud && (
                      <button
                        type="button"
                        disabled={isSyncingCloud}
                        onClick={async () => {
                          const ok = await onRefreshCloud();
                          onNotify(
                            ok ? 'Cloud snapshot refreshed.' : 'Could not sync right now.',
                            ok ? 'success' : 'warn',
                          );
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#fef3c7] border border-[#e8cfa0] text-[11px] font-bold text-[#b45309] cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${isSyncingCloud ? 'animate-spin' : ''}`}
                        />
                        <span>{isSyncingCloud ? 'Syncing...' : 'Refresh Cloud Data'}</span>
                      </button>
                    )}
                  </div>

                  {!isSupabaseConfigured && (
                    <div className="rounded-xl bg-[#fffaf0] border border-[#e8cfa0] p-3 space-y-1.5 text-[11px] text-[#786446]">
                      <p className="font-semibold text-[#292012]">
                        {SUPABASE_SETUP_GUIDE.summary}
                      </p>
                      <ul className="list-disc pl-4 space-y-0.5 font-mono-num text-[10px]">
                        <li>
                          Env Vars: {SUPABASE_SETUP_GUIDE.envVars.join(', ')}
                        </li>
                        <li>SQL Schema: {SUPABASE_SETUP_GUIDE.schemaFile}</li>
                        <li>Storage Bucket: {SUPABASE_SETUP_GUIDE.storageBucket}</li>
                      </ul>
                    </div>
                  )}
                </div>

                {/* Telegram Bot & Webhook Diagnostics + Sync */}
                {isSupabaseConfigured && (onCheckTelegramWebhook || onSyncTelegramWebhook) && (
                  <div className="bg-white border border-[#f3e4c3] rounded-2xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
                          <Send className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-xs font-bold text-[#292012]">
                            Telegram Bot &amp; Webhook Sync
                          </h3>
                          <p className="text-[11px] text-[#786446]">
                            Telegram မှ Button နှိပ်ခြင်းနှင့် /deduct, /balance Command များ Website နှင့် တိုက်ရိုက်ချိတ်ဆက်ရန်
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {onCheckTelegramWebhook && (
                          <button
                            type="button"
                            disabled={isCheckingTelegram || isSyncingTelegram}
                            onClick={handleCheckTelegramStatus}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-[11px] font-bold text-[#292012] hover:bg-[#fef3c7] cursor-pointer disabled:opacity-60"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${isCheckingTelegram ? 'animate-spin' : ''}`}
                            />
                            <span>{isCheckingTelegram ? 'Checking...' : 'Check Status'}</span>
                          </button>
                        )}
                        {onSyncTelegramWebhook && (
                          <button
                            type="button"
                            disabled={isSyncingTelegram || isCheckingTelegram}
                            onClick={handleSyncTelegramWebhook}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-600 text-white text-[11px] font-bold hover:bg-sky-700 cursor-pointer disabled:opacity-60"
                          >
                            <Send className="w-3 h-3" />
                            <span>
                              {isSyncingTelegram ? 'Syncing...' : 'Sync Webhook to This Site'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {telegramStatusError && (
                      <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[11px] text-red-800 break-words">
                        {telegramStatusError}
                      </div>
                    )}

                    {telegramStatus && (() => {
                      const webhookMatchesSite =
                        Boolean(telegramStatus.webhookUrl) &&
                        (!telegramStatus.expectedWebhookUrl ||
                          telegramStatus.webhookUrl === telegramStatus.expectedWebhookUrl);
                      return (
                        <div className="rounded-xl bg-[#fffaf0] border border-[#f3e4c3] p-3 space-y-1.5 text-[11px]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                !telegramStatus.configured
                                  ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                  : webhookMatchesSite
                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                    : 'bg-amber-100 text-amber-800 border border-amber-300'
                              }`}
                            >
                              {!telegramStatus.configured
                                ? 'Not Configured'
                                : webhookMatchesSite
                                  ? 'Webhook Active & Matched'
                                  : 'Webhook URL Mismatch — Click Sync'}
                            </span>
                            <span className="font-mono-num text-[10px] text-[#786446]">
                              Pending Updates: {telegramStatus.pendingUpdateCount} · Secret:{' '}
                              {telegramStatus.secretConfigured ? 'Set' : 'Not Set'}
                            </span>
                          </div>
                          <div className="font-mono-num text-[10px] text-[#292012] break-all">
                            <span className="font-bold text-[#786446]">Current URL: </span>
                            {telegramStatus.webhookUrl || '(Empty)'}
                          </div>
                          {telegramStatus.expectedWebhookUrl && (
                            <div className="font-mono-num text-[10px] text-[#786446] break-all">
                              <span className="font-bold">This Site URL: </span>
                              {telegramStatus.expectedWebhookUrl}
                            </div>
                          )}
                          {telegramStatus.lastErrorMessage && (
                            <div className="font-mono-num text-[10px] text-red-700 break-words">
                              <span className="font-bold">Last Error: </span>
                              {telegramStatus.lastErrorMessage}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    <div className="rounded-xl bg-sky-50/70 border border-sky-200 px-3 py-2 text-[10px] text-sky-900 space-y-0.5">
                      <div className="font-bold">Telegram Admin Bot Commands (Wallet &amp; Account Control):</div>
                      <div className="font-mono-num">
                        • /addbalance &lt;phone|email|userId&gt; &lt;amount&gt; (e.g. /addbalance 09123456789 5000)
                      </div>
                      <div className="font-mono-num">
                        • /deduct &lt;phone|email|userId&gt; &lt;amount&gt; (e.g. /deduct 09123456789 500)
                      </div>
                      <div className="font-mono-num">
                        • /balance &lt;phone|email|userId&gt; · Check current wallet balance
                      </div>
                      <div className="font-mono-num">
                        • /deleteaccount &lt;phone|email|userId&gt; · Delete account (with inline confirmation)
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 9A: CUSTOMER WARNINGS (1st & 2nd Final Warning) */}
            {activeTab === 'warnings' && (
              <div className="space-y-3.5">
                <form
                  onSubmit={handleSubmitWarningForm}
                  className="bg-white border border-amber-200 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-start gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
                      <AlertTriangle className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-xs font-extrabold text-[#292012]">
                        Send Warning (သတိပေးစာပို့ရန်)
                      </h3>
                      <p className="text-[11px] text-[#786446]">
                        Customer ၏ Inbox နှင့် Account စာမျက်နှာတွင် 1st Warning သို့မဟုတ် 2nd Final Warning သတိပေး Alert ပြသပေးပါမည်။
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-[#786446] mb-1">
                        Email
                      </label>
                      <input
                        type="email"
                        value={warnEmailInput}
                        onChange={(e) => setWarnEmailInput(e.target.value)}
                        placeholder="customer@example.com"
                        className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#786446] mb-1">
                        Phone Number
                      </label>
                      <input
                        type="text"
                        value={warnPhoneInput}
                        onChange={(e) => setWarnPhoneInput(e.target.value)}
                        placeholder="09xxxxxxxxx"
                        className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs text-[#292012] outline-none focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#786446] mb-1">
                        User ID
                      </label>
                      <input
                        type="text"
                        value={warnUserIdInput}
                        onChange={(e) => setWarnUserIdInput(e.target.value)}
                        placeholder="user-09xxxxxxxxx or UID"
                        className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs text-[#292012] outline-none focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#786446] mb-1">
                        Customer Name (Optional)
                      </label>
                      <input
                        type="text"
                        value={warnUserNameInput}
                        onChange={(e) => setWarnUserNameInput(e.target.value)}
                        placeholder="Customer display name"
                        className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  {/* Warning Level Selector */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-[#786446]">
                      Warning Level (သတိပေးချက် အဆင့်)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setWarnLevelInput(1)}
                        className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          warnLevelInput === 1
                            ? 'bg-amber-500 text-white border-amber-600 shadow-xs'
                            : 'bg-[#fffaf0] text-[#292012] border-[#e8cfa0] hover:border-amber-400'
                        }`}
                      >
                        <div className="text-[11px] font-extrabold">
                          ပထမအကြိမ် သတိပေးချက် (1st Warning)
                        </div>
                        <div
                          className={`text-[10px] mt-0.5 ${
                            warnLevelInput === 1 ? 'text-amber-50' : 'text-[#786446]'
                          }`}
                        >
                          ပထမဆုံးအကြိမ် သတိပေးအကြောင်းကြားစာ
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setWarnLevelInput(2)}
                        className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          warnLevelInput === 2
                            ? 'bg-red-600 text-white border-red-700 shadow-xs'
                            : 'bg-[#fffaf0] text-[#292012] border-[#e8cfa0] hover:border-red-400'
                        }`}
                      >
                        <div className="text-[11px] font-extrabold">
                          ဒုတိယအကြိမ် သတိပေးချက် (2nd Warning - Final Warning)
                        </div>
                        <div
                          className={`text-[10px] mt-0.5 ${
                            warnLevelInput === 2 ? 'text-red-50' : 'text-[#786446]'
                          }`}
                        >
                          နောက်ဆုံးသတိပေးချက် · ထပ်မံချိုးဖောက်ပါက Ban ခံရပါမည်
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Quick Warning Reasons */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-[#786446]">
                      Quick Warning Reasons (အမြန်ရွေးရန်)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_WARNING_REASONS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setWarnReasonInput(preset)}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                            warnReasonInput.trim() === preset
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-[#fffaf0] text-[#786446] border-[#e8cfa0] hover:border-amber-400'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#786446] mb-1">
                      Warning Reason (သတိပေးရသည့် အကြောင်းပြချက်)
                    </label>
                    <input
                      type="text"
                      value={warnReasonInput}
                      onChange={(e) => setWarnReasonInput(e.target.value)}
                      placeholder={DEFAULT_WARNING_REASON}
                      className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#786446] mb-1">
                      Custom Message (စိတ်ကြိုက် သတိပေးစာ · Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={warnCustomMessageInput}
                      onChange={(e) => setWarnCustomMessageInput(e.target.value)}
                      placeholder="Customer ထံ ထပ်ဆောင်းပေးပို့လိုသည့် စာသား ရေးသားနိုင်ပါသည်..."
                      className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-amber-500 resize-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmittingWarning || !onSendWarning}
                    className={`w-full h-11 rounded-xl text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                      warnLevelInput === 2
                        ? 'bg-red-600 hover:bg-red-700'
                        : 'bg-amber-600 hover:bg-amber-700'
                    }`}
                  >
                    <AlertTriangle className="w-4 h-4" />
                    <span>
                      {isSubmittingWarning
                        ? 'Sending Warning...'
                        : `Send ${getWarningShortBadge(warnLevelInput)} (သတိပေးစာပို့မည်)`}
                    </span>
                  </button>
                </form>

                {/* Active Warned Users List */}
                <div className="bg-white border border-[#f3e4c3] rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-[#292012]">
                      Warned Customers ({safeUserWarnings.length})
                    </h4>
                    <span className="text-[10px] text-[#786446] font-mono-num">
                      Table: user_warnings
                    </span>
                  </div>

                  {safeUserWarnings.length === 0 ? (
                    <div className="rounded-xl bg-[#fffaf0] border border-[#f3e4c3] p-5 text-center text-xs text-[#786446]">
                      လက်ရှိ သတိပေးစာပို့ထားသော Customer မရှိသေးပါ။
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {safeUserWarnings.map((warn) => {
                        const isFinal = warn.warningLevel === 2;
                        const alreadyBanned = Boolean(
                          findCustomerActiveBan({
                            userId: warn.userId,
                            phone: warn.phone,
                            email: warn.email,
                          }),
                        );
                        return (
                          <div
                            key={warn.id}
                            className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                              isFinal
                                ? 'bg-red-50/50 border-red-200'
                                : 'bg-amber-50/60 border-amber-200'
                            }`}
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-white text-[10px] font-bold ${
                                    isFinal ? 'bg-red-600' : 'bg-amber-600'
                                  }`}
                                >
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>{getWarningShortBadge(warn.warningLevel)}</span>
                                </span>
                                {warn.userName && (
                                  <span className="text-xs font-bold text-[#292012]">
                                    {warn.userName}
                                  </span>
                                )}
                                {warn.phone && (
                                  <span className="font-mono-num text-[11px] font-bold text-[#786446]">
                                    {warn.phone}
                                  </span>
                                )}
                                {warn.email && (
                                  <span className="font-mono-num text-[11px] text-[#786446]">
                                    {warn.email}
                                  </span>
                                )}
                              </div>

                              {warn.userId && (
                                <div className="font-mono-num text-[10px] text-[#9c8665] truncate">
                                  UID: {warn.userId}
                                </div>
                              )}

                              <div className="text-[11px] text-[#292012]">
                                <span className="font-bold">Reason: </span>
                                <span>{warn.reason}</span>
                              </div>

                              {warn.customMessage && (
                                <div className="text-[11px] text-[#786446]">
                                  <span className="font-bold">Message: </span>
                                  <span>{warn.customMessage}</span>
                                </div>
                              )}

                              <div className="font-mono-num text-[10px] text-[#9c8665]">
                                {warn.createdAt}
                                {warn.sentBy ? ` · by ${warn.sentBy}` : ''}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {onClearWarning && (
                                <button
                                  type="button"
                                  disabled={clearingWarningId === warn.id}
                                  onClick={() => handleClearWarning(warn)}
                                  className="px-3 py-2 rounded-xl bg-white border border-emerald-300 text-emerald-700 text-[11px] font-bold hover:bg-emerald-50 cursor-pointer disabled:opacity-60"
                                >
                                  {clearingWarningId === warn.id
                                    ? 'Clearing...'
                                    : 'Clear Warning'}
                                </button>
                              )}
                              {(onEscalateWarningToBan || onBanUser) && (
                                alreadyBanned ? (
                                  <button
                                    type="button"
                                    onClick={() => setActiveTab('banned')}
                                    className="px-3 py-2 rounded-xl bg-red-100 border border-red-300 text-red-800 text-[11px] font-bold cursor-pointer"
                                  >
                                    Banned
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={escalatingWarningId === warn.id}
                                    onClick={() => handleEscalateWarningToBan(warn)}
                                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-red-600 text-white text-[11px] font-bold hover:bg-red-700 cursor-pointer disabled:opacity-60"
                                  >
                                    <Ban className="w-3 h-3" />
                                    <span>
                                      {escalatingWarningId === warn.id
                                        ? 'Banning...'
                                        : 'Escalate to Ban'}
                                    </span>
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 9: BANNED ACCOUNTS */}
            {activeTab === 'banned' && (
              <div className="space-y-3.5">
                <form
                  onSubmit={handleSubmitBanForm}
                  className="bg-white border border-red-200 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-start gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center shrink-0">
                      <ShieldAlert className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-xs font-extrabold text-[#292012]">
                        Ban Suspicious Account (အကောင့်ပိတ်သိမ်းရန်)
                      </h3>
                      <p className="text-[11px] text-[#786446]">
                        Email, Phone, သို့မဟုတ် User ID ထည့်သွင်းပြီး Reason ဖြင့် Ban လုပ်ပါ။ Ban ခံရသူသည် Order တင်ခြင်းနှင့် Recharge တင်ခြင်း မပြုလုပ်နိုင်တော့ပါ။
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-[#786446] mb-1">
                        Email
                      </label>
                      <input
                        type="email"
                        value={banEmailInput}
                        onChange={(e) => setBanEmailInput(e.target.value)}
                        placeholder="customer@example.com"
                        className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-red-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#786446] mb-1">
                        Phone Number
                      </label>
                      <input
                        type="text"
                        value={banPhoneInput}
                        onChange={(e) => setBanPhoneInput(e.target.value)}
                        placeholder="09xxxxxxxxx"
                        className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs text-[#292012] outline-none focus:border-red-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#786446] mb-1">
                        User ID
                      </label>
                      <input
                        type="text"
                        value={banUserIdInput}
                        onChange={(e) => setBanUserIdInput(e.target.value)}
                        placeholder="user-09xxxxxxxxx or UID"
                        className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] font-mono-num text-xs text-[#292012] outline-none focus:border-red-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#786446] mb-1">
                        Customer Name (Optional)
                      </label>
                      <input
                        type="text"
                        value={banUserNameInput}
                        onChange={(e) => setBanUserNameInput(e.target.value)}
                        placeholder="Customer display name"
                        className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-red-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-[#786446]">
                      Quick Ban Reasons
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        'Suspicious activity detected',
                        'Fake payment receipt (ပြေစာအတု)',
                        'Multiple unauthorized orders',
                        'Abuse / Fraudulent recharge attempt',
                      ].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setBanReasonInput(preset)}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                            banReasonInput.trim() === preset
                              ? 'bg-red-600 text-white border-red-600'
                              : 'bg-[#fffaf0] text-[#786446] border-[#e8cfa0] hover:border-red-300'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#786446] mb-1">
                      Ban Reason (Customer မြင်ရပါမည်)
                    </label>
                    <textarea
                      rows={2}
                      value={banReasonInput}
                      onChange={(e) => setBanReasonInput(e.target.value)}
                      placeholder="Suspicious activity detected"
                      className="w-full px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-red-500 resize-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmittingBan || !onBanUser}
                    className="w-full h-11 rounded-xl bg-red-600 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-red-700 cursor-pointer disabled:opacity-60"
                  >
                    <Ban className="w-4 h-4" />
                    <span>{isSubmittingBan ? 'Banning...' : 'Ban Account'}</span>
                  </button>
                </form>

                {/* Active Banned Accounts List */}
                <div className="bg-white border border-[#f3e4c3] rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-[#292012]">
                      Banned Accounts ({safeBannedUsers.length})
                    </h4>
                    <span className="text-[10px] text-[#786446] font-mono-num">
                      Table: banned_users
                    </span>
                  </div>

                  {safeBannedUsers.length === 0 ? (
                    <div className="rounded-xl bg-[#fffaf0] border border-[#f3e4c3] p-5 text-center text-xs text-[#786446]">
                      လက်ရှိ Ban ထားသော Customer Account မရှိသေးပါ။
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {safeBannedUsers.map((ban) => (
                        <div
                          key={ban.id}
                          className="rounded-xl bg-red-50/50 border border-red-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-600 text-white text-[10px] font-bold">
                                <Ban className="w-3 h-3" />
                                <span>BANNED</span>
                              </span>
                              {ban.userName && (
                                <span className="text-xs font-bold text-[#292012]">
                                  {ban.userName}
                                </span>
                              )}
                              {ban.phone && (
                                <span className="font-mono-num text-[11px] font-bold text-[#786446]">
                                  {ban.phone}
                                </span>
                              )}
                              {ban.email && (
                                <span className="font-mono-num text-[11px] text-[#786446]">
                                  {ban.email}
                                </span>
                              )}
                            </div>

                            {ban.userId && (
                              <div className="font-mono-num text-[10px] text-[#9c8665] truncate">
                                UID: {ban.userId}
                              </div>
                            )}

                            <div className="text-[11px] text-red-800">
                              <span className="font-bold">Reason: </span>
                              <span>{ban.reason}</span>
                            </div>

                            <div className="font-mono-num text-[10px] text-[#9c8665]">
                              {ban.createdAt}
                              {ban.bannedBy ? ` · by ${ban.bannedBy}` : ''}
                            </div>
                          </div>

                          {onUnbanUser && (
                            <button
                              type="button"
                              disabled={unbanningId === ban.id}
                              onClick={() => handleUnbanAccount(ban)}
                              className="px-3 py-2 rounded-xl bg-white border border-emerald-300 text-emerald-700 text-[11px] font-bold hover:bg-emerald-50 cursor-pointer shrink-0 disabled:opacity-60"
                            >
                              {unbanningId === ban.id ? 'Unbanning...' : 'Unban Account'}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Reject / Refund Reason Modal */}
            {rejectTarget && (() => {
              const isOrder = rejectTarget.type === 'order';
              const quickTags = isOrder
                ? REJECT_QUICK_REASONS_ORDER
                : REJECT_QUICK_REASONS_RECHARGE;

              return (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="reject-reason-modal-title"
                  onClick={() => {
                    setRejectTarget(null);
                    setRejectReasonInput('');
                  }}
                  className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
                >
                  <form
                    onSubmit={handleConfirmReject}
                    onClick={(e) => e.stopPropagation()}
                    className="w-full max-w-[430px] sm:max-w-md bg-[#fdf8ee] rounded-t-3xl sm:rounded-2xl border border-[#e8cfa0] shadow-2xl overflow-hidden"
                  >
                    <div className="flex items-center justify-between px-4 py-3 border-b border-[#f3e4c3] bg-white">
                      <div className="min-w-0">
                        <h3
                          id="reject-reason-modal-title"
                          className="text-sm font-bold text-[#292012] truncate"
                        >
                          {isOrder
                            ? `Reject & Refund ${rejectTarget.item.orderNo}`
                            : `Reject Recharge ${rejectTarget.item.rechargeNo}`}
                        </h3>
                        <p className="text-[11px] text-[#786446] truncate">
                          {isOrder
                            ? `${rejectTarget.item.gameTitle} · ${formatMmk(rejectTarget.item.totalPriceMmk)} ကို Wallet ထဲသို့ ပြန်အမ်းပါမည်`
                            : `${rejectTarget.item.provider} · ${formatMmk(rejectTarget.item.amountMmk)}`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setRejectTarget(null);
                          setRejectReasonInput('');
                        }}
                        aria-label="Close reject reason modal"
                        className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-[#786446] hover:bg-[#fffaf0] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="p-4 space-y-3">
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold text-[#786446]">
                          Quick Reasons (အမြန်ရွေးရန် နှိပ်ပါ)
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {quickTags.map((tag) => {
                            const selected = rejectReasonInput.trim() === tag;
                            return (
                              <button
                                key={tag}
                                type="button"
                                onClick={() =>
                                  setRejectReasonInput((prev) =>
                                    prev.trim() === tag ? '' : tag,
                                  )
                                }
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                                  selected
                                    ? 'bg-[#292012] text-[#fef3c7] border-[#292012]'
                                    : 'bg-white text-[#786446] border-[#e8cfa0] hover:border-[#d97706] hover:text-[#292012]'
                                }`}
                              >
                                {tag}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="admin-reject-reason-input"
                          className="block text-[11px] font-bold text-[#786446] mb-1"
                        >
                          Admin မှတ်ချက် / အကြောင်းပြချက် (Customer မြင်ရပါမည်)
                        </label>
                        <textarea
                          id="admin-reject-reason-input"
                          rows={3}
                          autoFocus
                          value={rejectReasonInput}
                          onChange={(e) => setRejectReasonInput(e.target.value)}
                          placeholder={
                            isOrder
                              ? 'ဥပမာ - Game ID မှားယွင်းနေပါသည် (အလွတ်ထားပါက Default စာသားပို့ပါမည်)'
                              : 'ဥပမာ - ပြေစာမမှန်ကန်ပါ (အလွတ်ထားပါက Default စာသားပို့ပါမည်)'
                          }
                          className="w-full px-3 py-2 rounded-xl bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706] resize-none"
                        />
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setRejectTarget(null);
                            setRejectReasonInput('');
                          }}
                          className="flex-1 h-11 rounded-xl bg-white border border-[#e8cfa0] text-xs font-bold text-[#786446] hover:text-[#292012] cursor-pointer"
                        >
                          မပယ်ဖျက်ပါ (Cancel)
                        </button>
                        <button
                          type="submit"
                          className="flex-1 h-11 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 cursor-pointer"
                        >
                          {isOrder ? 'Confirm Reject & Refund' : 'Confirm Reject'}
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              );
            })()}

            {/* Quick Send Warning Modal (from Recharge/Order row) */}
            {warnModalTarget && (
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="quick-warn-modal-title"
                onClick={() => {
                  setWarnModalTarget(null);
                  setWarnModalLevelInput(1);
                  setWarnModalReasonInput(DEFAULT_WARNING_REASON);
                  setWarnModalCustomMessageInput('');
                }}
                className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
              >
                <form
                  onSubmit={handleConfirmQuickWarning}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-[430px] sm:max-w-md bg-[#fdf8ee] rounded-t-3xl sm:rounded-2xl border border-amber-200 shadow-2xl overflow-hidden"
                >
                  <div className="flex items-center justify-between px-4 py-3 border-b border-amber-100 bg-white">
                    <div className="min-w-0">
                      <h3
                        id="quick-warn-modal-title"
                        className="text-sm font-bold text-amber-800 truncate flex items-center gap-1.5"
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>Send Warning ({warnModalTarget.sourceLabel})</span>
                      </h3>
                      <p className="text-[11px] text-[#786446] truncate font-mono-num">
                        {[
                          warnModalTarget.userName,
                          warnModalTarget.phone,
                          warnModalTarget.email,
                          warnModalTarget.userId,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setWarnModalTarget(null);
                        setWarnModalLevelInput(1);
                        setWarnModalReasonInput(DEFAULT_WARNING_REASON);
                        setWarnModalCustomMessageInput('');
                      }}
                      aria-label="Close warning modal"
                      className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-[#786446] hover:bg-[#fffaf0] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-4 space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setWarnModalLevelInput(1)}
                        className={`p-2 rounded-xl border text-left cursor-pointer ${
                          warnModalLevelInput === 1
                            ? 'bg-amber-500 text-white border-amber-600'
                            : 'bg-white text-[#292012] border-[#e8cfa0]'
                        }`}
                      >
                        <div className="text-[11px] font-extrabold">1st Warning</div>
                        <div className="text-[10px] opacity-90">ပထမအကြိမ် သတိပေးချက်</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setWarnModalLevelInput(2)}
                        className={`p-2 rounded-xl border text-left cursor-pointer ${
                          warnModalLevelInput === 2
                            ? 'bg-red-600 text-white border-red-700'
                            : 'bg-white text-[#292012] border-[#e8cfa0]'
                        }`}
                      >
                        <div className="text-[11px] font-extrabold">2nd Warning (Final)</div>
                        <div className="text-[10px] opacity-90">နောက်ဆုံးအကြိမ် သတိပေးချက်</div>
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_WARNING_REASONS.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setWarnModalReasonInput(tag)}
                          className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                            warnModalReasonInput.trim() === tag
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-white text-[#786446] border-[#e8cfa0] hover:border-amber-400'
                          }`}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>

                    <div>
                      <label
                        htmlFor="admin-quick-warn-reason"
                        className="block text-[11px] font-bold text-[#786446] mb-1"
                      >
                        Warning Reason
                      </label>
                      <input
                        id="admin-quick-warn-reason"
                        type="text"
                        value={warnModalReasonInput}
                        onChange={(e) => setWarnModalReasonInput(e.target.value)}
                        placeholder={DEFAULT_WARNING_REASON}
                        className="w-full px-3 py-2 rounded-xl bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-amber-500"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="admin-quick-warn-message"
                        className="block text-[11px] font-bold text-[#786446] mb-1"
                      >
                        Custom Message (Optional)
                      </label>
                      <textarea
                        id="admin-quick-warn-message"
                        rows={2}
                        value={warnModalCustomMessageInput}
                        onChange={(e) => setWarnModalCustomMessageInput(e.target.value)}
                        placeholder="စိတ်ကြိုက် သတိပေးစာ ထည့်သွင်းနိုင်ပါသည်..."
                        className="w-full px-3 py-2 rounded-xl bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-amber-500 resize-none"
                      />
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setWarnModalTarget(null);
                          setWarnModalLevelInput(1);
                          setWarnModalReasonInput(DEFAULT_WARNING_REASON);
                          setWarnModalCustomMessageInput('');
                        }}
                        className="flex-1 h-11 rounded-xl bg-white border border-[#e8cfa0] text-xs font-bold text-[#786446] hover:text-[#292012] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isSubmittingWarning}
                        className={`flex-1 h-11 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-60 ${
                          warnModalLevelInput === 2
                            ? 'bg-red-600 hover:bg-red-700'
                            : 'bg-amber-600 hover:bg-amber-700'
                        }`}
                      >
                        {isSubmittingWarning
                          ? 'Sending...'
                          : `Send ${getWarningShortBadge(warnModalLevelInput)}`}
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            )}

            {/* Quick Ban Account Confirmation Modal */}
            {banModalTarget && (
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="quick-ban-modal-title"
                onClick={() => {
                  setBanModalTarget(null);
                  setBanModalReasonInput(DEFAULT_BAN_REASON);
                }}
                className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
              >
                <form
                  onSubmit={handleConfirmQuickBan}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-[430px] sm:max-w-md bg-[#fdf8ee] rounded-t-3xl sm:rounded-2xl border border-red-200 shadow-2xl overflow-hidden"
                >
                  <div className="flex items-center justify-between px-4 py-3 border-b border-red-100 bg-white">
                    <div className="min-w-0">
                      <h3
                        id="quick-ban-modal-title"
                        className="text-sm font-bold text-red-700 truncate flex items-center gap-1.5"
                      >
                        <Ban className="w-4 h-4 shrink-0" />
                        <span>Ban Customer ({banModalTarget.sourceLabel})</span>
                      </h3>
                      <p className="text-[11px] text-[#786446] truncate font-mono-num">
                        {[
                          banModalTarget.userName,
                          banModalTarget.phone,
                          banModalTarget.email,
                          banModalTarget.userId,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setBanModalTarget(null);
                        setBanModalReasonInput(DEFAULT_BAN_REASON);
                      }}
                      aria-label="Close ban modal"
                      className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-[#786446] hover:bg-[#fffaf0] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-4 space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        'Suspicious activity detected',
                        'Fake payment receipt (ပြေစာအတု)',
                        'Fraudulent recharge / order abuse',
                      ].map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setBanModalReasonInput(tag)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                            banModalReasonInput.trim() === tag
                              ? 'bg-red-600 text-white border-red-600'
                              : 'bg-white text-[#786446] border-[#e8cfa0] hover:border-red-300'
                          }`}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>

                    <div>
                      <label
                        htmlFor="admin-quick-ban-reason"
                        className="block text-[11px] font-bold text-[#786446] mb-1"
                      >
                        Ban Reason (Customer မြင်ရပါမည်)
                      </label>
                      <textarea
                        id="admin-quick-ban-reason"
                        rows={3}
                        autoFocus
                        value={banModalReasonInput}
                        onChange={(e) => setBanModalReasonInput(e.target.value)}
                        placeholder={DEFAULT_BAN_REASON}
                        className="w-full px-3 py-2 rounded-xl bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-red-500 resize-none"
                      />
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setBanModalTarget(null);
                          setBanModalReasonInput(DEFAULT_BAN_REASON);
                        }}
                        className="flex-1 h-11 rounded-xl bg-white border border-[#e8cfa0] text-xs font-bold text-[#786446] hover:text-[#292012] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isSubmittingBan}
                        className="flex-1 h-11 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 cursor-pointer disabled:opacity-60"
                      >
                        {isSubmittingBan ? 'Banning...' : 'Confirm Ban Account'}
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            )}

            {/* Quick Silent Wallet Deduction Modal */}
            {deductModalTarget && (() => {
              const liveMatched = findCustomerWalletRecord(deductModalTarget);
              const currentBal =
                liveMatched?.walletBalance ?? deductModalTarget.currentBalance;
              const parsedModalAmount = Math.max(
                0,
                Math.round(Number(deductModalAmountInput.replace(/,/g, '').trim()) || 0),
              );
              const afterBal =
                typeof currentBal === 'number'
                  ? Math.max(0, currentBal - parsedModalAmount)
                  : null;

              return (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="quick-deduct-modal-title"
                  onClick={() => {
                    setDeductModalTarget(null);
                    setDeductModalAmountInput('500');
                  }}
                  className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
                >
                  <form
                    onSubmit={handleConfirmQuickDeduct}
                    onClick={(e) => e.stopPropagation()}
                    className="w-full max-w-[430px] sm:max-w-md bg-[#fdf8ee] rounded-t-3xl sm:rounded-2xl border border-emerald-200 shadow-2xl overflow-hidden"
                  >
                    <div className="flex items-center justify-between px-4 py-3 border-b border-emerald-100 bg-white">
                      <div className="min-w-0">
                        <h3
                          id="quick-deduct-modal-title"
                          className="text-sm font-bold text-emerald-800 truncate flex items-center gap-1.5"
                        >
                          <MinusCircle className="w-4 h-4 shrink-0" />
                          <span>Deduct Wallet ({deductModalTarget.sourceLabel})</span>
                        </h3>
                        <p className="text-[11px] text-[#786446] truncate font-mono-num">
                          {[
                            deductModalTarget.userName,
                            deductModalTarget.phone,
                            deductModalTarget.email,
                            deductModalTarget.userId,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setDeductModalTarget(null);
                          setDeductModalAmountInput('500');
                        }}
                        aria-label="Close deduct wallet modal"
                        className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-[#786446] hover:bg-[#fffaf0] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="p-4 space-y-3">
                      {typeof currentBal === 'number' && (
                        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 flex items-center justify-between font-mono-num text-[11px]">
                          <span className="font-bold text-emerald-900">
                            Current Balance: {formatMmk(currentBal)}
                          </span>
                          {parsedModalAmount > 0 && afterBal !== null && (
                            <span className="font-bold text-emerald-700">
                              After: {formatMmk(afterBal)}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_DEDUCT_AMOUNTS.map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setDeductModalAmountInput(String(amt))}
                            className={`px-2.5 py-1.5 rounded-lg font-mono-num text-[11px] font-bold border transition-colors cursor-pointer ${
                              parsedModalAmount === amt
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white text-[#292012] border-[#e8cfa0] hover:border-emerald-400'
                            }`}
                          >
                            -{formatMmk(amt)}
                          </button>
                        ))}
                      </div>

                      <div>
                        <label
                          htmlFor="admin-quick-deduct-amount"
                          className="block text-[11px] font-bold text-[#786446] mb-1"
                        >
                          Deduct Amount (MMK)
                        </label>
                        <input
                          id="admin-quick-deduct-amount"
                          type="number"
                          min={1}
                          step="any"
                          autoFocus
                          value={deductModalAmountInput}
                          onChange={(e) => setDeductModalAmountInput(e.target.value)}
                          placeholder="500, 1000, or custom amount"
                          className="w-full px-3 py-2 rounded-xl bg-white border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-emerald-500"
                        />
                      </div>

                      <p className="text-[10px] text-[#786446]">
                        * Wallet လက်ကျန်ငွေ 0 အောက် မကျစေဘဲ တိတ်တဆိတ် နှုတ်ယူပါမည် (Customer ဘက်တွင် Alert / Warning မပေါ်ပါ)။
                      </p>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setDeductModalTarget(null);
                            setDeductModalAmountInput('500');
                          }}
                          className="flex-1 h-11 rounded-xl bg-white border border-[#e8cfa0] text-xs font-bold text-[#786446] hover:text-[#292012] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmittingDeduct}
                          className="flex-1 h-11 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer disabled:opacity-60"
                        >
                          {isSubmittingDeduct ? 'Deducting...' : 'Confirm Deduct'}
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              );
            })()}

            {/* Quick Admin Add Balance Modal */}
            {addModalTarget && (() => {
              const liveMatched = findCustomerWalletRecord(addModalTarget);
              const currentBal =
                liveMatched?.walletBalance ?? addModalTarget.currentBalance;
              const parsedModalAmount = Math.max(
                0,
                Math.round(Number(addModalAmountInput.replace(/,/g, '').trim()) || 0),
              );
              const afterBal =
                typeof currentBal === 'number'
                  ? currentBal + parsedModalAmount
                  : null;

              return (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="quick-add-wallet-modal-title"
                  onClick={() => {
                    setAddModalTarget(null);
                    setAddModalAmountInput('5000');
                    setAddModalNoteInput('');
                  }}
                  className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
                >
                  <form
                    onSubmit={handleConfirmQuickAddModal}
                    onClick={(e) => e.stopPropagation()}
                    className="w-full max-w-[430px] sm:max-w-md bg-[#fdf8ee] rounded-t-3xl sm:rounded-2xl border border-emerald-200 shadow-2xl overflow-hidden"
                  >
                    <div className="flex items-center justify-between px-4 py-3 border-b border-emerald-100 bg-white">
                      <div className="min-w-0">
                        <h3
                          id="quick-add-wallet-modal-title"
                          className="text-sm font-bold text-emerald-800 truncate flex items-center gap-1.5"
                        >
                          <PlusCircle className="w-4 h-4 shrink-0" />
                          <span>Add Balance ({addModalTarget.sourceLabel})</span>
                        </h3>
                        <p className="text-[11px] text-[#786446] truncate font-mono-num">
                          {[
                            addModalTarget.userName,
                            addModalTarget.phone,
                            addModalTarget.email,
                            addModalTarget.userId,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAddModalTarget(null);
                          setAddModalAmountInput('5000');
                          setAddModalNoteInput('');
                        }}
                        aria-label="Close add balance modal"
                        className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-[#786446] hover:bg-[#fffaf0] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="p-4 space-y-3">
                      {typeof currentBal === 'number' && (
                        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 flex items-center justify-between font-mono-num text-[11px]">
                          <span className="font-bold text-emerald-900">
                            Current Balance: {formatMmk(currentBal)}
                          </span>
                          {parsedModalAmount > 0 && afterBal !== null && (
                            <span className="font-bold text-emerald-700">
                              After Add: {formatMmk(afterBal)}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_ADD_AMOUNTS.map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setAddModalAmountInput(String(amt))}
                            className={`px-2.5 py-1.5 rounded-lg font-mono-num text-[11px] font-bold border transition-colors cursor-pointer ${
                              parsedModalAmount === amt
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white text-[#292012] border-[#e8cfa0] hover:border-emerald-400'
                            }`}
                          >
                            +{formatMmk(amt)}
                          </button>
                        ))}
                      </div>

                      <div>
                        <label
                          htmlFor="admin-quick-add-amount"
                          className="block text-[11px] font-bold text-[#786446] mb-1"
                        >
                          Add Amount (MMK)
                        </label>
                        <input
                          id="admin-quick-add-amount"
                          type="number"
                          min={1}
                          step="any"
                          autoFocus
                          value={addModalAmountInput}
                          onChange={(e) => setAddModalAmountInput(e.target.value)}
                          placeholder="5000, 10000, or custom amount"
                          className="w-full px-3 py-2 rounded-xl bg-white border border-[#e8cfa0] font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-emerald-500"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="admin-quick-add-note"
                          className="block text-[11px] font-bold text-[#786446] mb-1"
                        >
                          Note (Optional)
                        </label>
                        <input
                          id="admin-quick-add-note"
                          type="text"
                          value={addModalNoteInput}
                          onChange={(e) => setAddModalNoteInput(e.target.value)}
                          placeholder="e.g. Manual Top-up / Bonus"
                          className="w-full px-3 py-2 rounded-xl bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-emerald-500"
                        />
                      </div>

                      <p className="text-[10px] text-[#786446]">
                        * လက်ရှိ Wallet လက်ကျန်ငွေထဲသို့ ပေါင်းထည့်ပေးမည်ဖြစ်ပြီး Transaction History တွင် &quot;Admin Added&quot; အဖြစ် မှတ်တမ်းတင်ပေးပါမည်။
                      </p>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setAddModalTarget(null);
                            setAddModalAmountInput('5000');
                            setAddModalNoteInput('');
                          }}
                          className="flex-1 h-11 rounded-xl bg-white border border-[#e8cfa0] text-xs font-bold text-[#786446] hover:text-[#292012] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmittingAddWallet}
                          className="flex-1 h-11 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer disabled:opacity-60"
                        >
                          {isSubmittingAddWallet ? 'Adding...' : 'Confirm Add Balance'}
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              );
            })()}

            {/* Delete Customer Account Permanently Confirmation Modal */}
            {deleteAccountModalTarget && (() => {
              const liveMatched = findCustomerWalletRecord(deleteAccountModalTarget);
              const currentBal =
                liveMatched?.walletBalance ?? deleteAccountModalTarget.currentBalance;
              const isConfirmPhraseValid = deleteAccountConfirmInput.trim() === 'DELETE';

              return (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="delete-account-modal-title"
                  onClick={handleCloseDeleteAccountModal}
                  className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
                >
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="w-full max-w-[440px] sm:max-w-md bg-[#fdf8ee] rounded-t-3xl sm:rounded-2xl border border-red-300 shadow-2xl overflow-hidden"
                  >
                    <div className="flex items-center justify-between px-4 py-3 border-b border-red-100 bg-white">
                      <div className="min-w-0">
                        <h3
                          id="delete-account-modal-title"
                          className="text-sm font-bold text-red-700 truncate flex items-center gap-1.5"
                        >
                          <UserX className="w-4 h-4 shrink-0" />
                          <span>Delete account permanently</span>
                        </h3>
                        <p className="text-[11px] text-[#786446] truncate">
                          {deleteAccountModalTarget.sourceLabel}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isSubmittingDeleteAccount}
                        onClick={handleCloseDeleteAccountModal}
                        aria-label="Close delete account modal"
                        className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-[#786446] hover:bg-[#fffaf0] cursor-pointer disabled:opacity-50"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="p-4 space-y-3">
                      <div className="rounded-xl bg-red-50 border border-red-200 p-3 space-y-1.5">
                        <div className="flex items-center gap-2 text-xs font-extrabold text-red-800">
                          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                          <span>Irreversible action — no undo or restore</span>
                        </div>
                        <p className="text-[11px] text-red-700 leading-relaxed">
                          This will permanently delete <strong>{deleteAccountModalTarget.sourceLabel}</strong> and erase all associated data: auth identity &amp; active sessions, profile, wallet balance, orders, recharge/top-up records &amp; receipt files, VIP claims, referrals, gift code redemptions, spin wheel records, mini-game tickets/sessions, bans, and warnings.
                        </p>
                      </div>

                      <div className="rounded-xl bg-white border border-[#f3e4c3] p-3 space-y-1 text-[11px] font-mono-num">
                        {deleteAccountModalTarget.userName && (
                          <div className="text-[#292012]">
                            <span className="text-[#786446]">Name: </span>
                            <span className="font-bold">{deleteAccountModalTarget.userName}</span>
                          </div>
                        )}
                        {deleteAccountModalTarget.phone && (
                          <div className="text-[#292012]">
                            <span className="text-[#786446]">Phone: </span>
                            <span className="font-bold">{deleteAccountModalTarget.phone}</span>
                          </div>
                        )}
                        {deleteAccountModalTarget.email && (
                          <div className="text-[#292012] break-all">
                            <span className="text-[#786446]">Email: </span>
                            <span className="font-bold">{deleteAccountModalTarget.email}</span>
                          </div>
                        )}
                        {deleteAccountModalTarget.userId && (
                          <div className="text-[#292012] break-all">
                            <span className="text-[#786446]">UID: </span>
                            <span>{deleteAccountModalTarget.userId}</span>
                          </div>
                        )}
                        {typeof currentBal === 'number' && (
                          <div className="text-emerald-700 font-bold pt-0.5">
                            Wallet Balance: {formatMmk(currentBal)}
                          </div>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="confirm-delete-account-input"
                          className="block text-[11px] font-bold text-[#292012]"
                        >
                          Type <span className="font-mono-num text-red-700 bg-red-50 px-1 py-0.5 rounded border border-red-200">DELETE</span> to enable permanent deletion
                        </label>
                        <input
                          id="confirm-delete-account-input"
                          type="text"
                          value={deleteAccountConfirmInput}
                          onChange={(e) => {
                            setDeleteAccountConfirmInput(e.target.value);
                            if (deleteAccountError) setDeleteAccountError(null);
                          }}
                          placeholder="Type DELETE"
                          autoComplete="off"
                          spellCheck={false}
                          disabled={isSubmittingDeleteAccount}
                          className="w-full h-10 px-3 rounded-xl bg-white border border-red-200 font-mono-num text-xs font-bold text-[#292012] outline-none focus:border-red-500 disabled:opacity-60"
                        />
                      </div>

                      {deleteAccountError && (
                        <div
                          role="alert"
                          className="rounded-xl bg-red-100 border border-red-300 px-3 py-2 text-[11px] font-semibold text-red-800"
                        >
                          {deleteAccountError}
                        </div>
                      )}

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={isSubmittingDeleteAccount}
                          onClick={handleCloseDeleteAccountModal}
                          className="flex-1 h-11 rounded-xl bg-white border border-[#e8cfa0] text-xs font-bold text-[#786446] hover:text-[#292012] cursor-pointer disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={!isConfirmPhraseValid || isSubmittingDeleteAccount}
                          onClick={() => void handleConfirmDeleteAccount()}
                          className="flex-1 h-11 rounded-xl bg-red-600 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-red-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>
                            {isSubmittingDeleteAccount
                              ? 'Deleting...'
                              : 'Delete account permanently'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Slip Preview Lightbox */}
            {previewSlipUrl && (
              <div className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4">
                <div className="max-w-md w-full bg-white rounded-2xl overflow-hidden border border-[#e8cfa0]">
                  <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[#f3e4c3]">
                    <span className="text-xs font-bold text-[#292012]">
                      Payment Screenshot
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewSlipUrl(null)}
                      className="px-2.5 py-1 rounded-lg bg-[#fffaf0] text-xs font-bold text-[#292012] cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <img
                    src={previewSlipUrl}
                    alt="Full payment slip preview"
                    referrerPolicy="no-referrer"
                    className="w-full max-h-[70vh] object-contain bg-[#fdf8ee]"
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
