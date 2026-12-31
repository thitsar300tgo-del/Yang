import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GAMES_CATALOG,
  INITIAL_INBOX_MESSAGES,
  PAYMENT_ACCOUNTS,
  PROMO_SLIDES,
  SHOP_CONTACT,
} from '../data/catalog';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';
import {
  changeAccountPassword,
  claimCloudVipBonus,
  createCloudOrder,
  createCloudRecharge,
  deriveUserIdFromPhone,
  applyCustomerReferralCode,
  claimCustomerReferralBonuses,
  fetchAdminCloudSnapshot,
  fetchCloudSnapshot,
  fetchCustomerReferralData,
  notifyTelegramOrder,
  notifyTelegramRecharge,
  performAdminCloudAction,
  playCloudSpinWheel,
  completeGameSessionOnServer,
  fetchGamesStatusFromServer,
  playHubSpinWheelOnServer,
  purchaseGameTicketsOnServer,
  removeLocalDirectoryEntry,
  saveCustomerAvatarToCloud,
  saveCustomerReferralCodeToCloud,
  startGameSessionOnServer,
  syncShopSettingsToCloud,
  redeemGiftCodeOnServer,
  listGiftCodesAdminApi,
  createGiftCodeAdminApi,
  updateGiftCodeAdminApi,
  toggleGiftCodeAdminApi,
  deleteGiftCodeAdminApi,
  fetchGiftCodeRedemptionsAdminApi,
  fetchAdminSpinChancesOverviewApi,
  adjustAdminSpinChanceApi,
  resetAdminUserSpinsTodayApi,
  resetAdminAllSpinsTodayApi,
  type ServerLuckySpinStatus,
  type DeletedAccountSummary,
  type TelegramNotifyResult,
} from '../lib/supabaseStore';
import {
  syncInboxMessagesWithRecords,
  upsertOrderInboxMessage,
  upsertRechargeInboxMessage,
} from '../utils/inboxMessages';
import type {
  AvatarPreset,
  BannedUserRecord,
  CustomerWalletRecord,
  GameInputMode,
  GameItem,
  GamePackage,
  GameRewardTier,
  GameSessionSummary,
  HubSpinHistoryRecord,
  HubSpinSegment,
  InboxMessage,
  MiniGameId,
  SpinChanceAccountSummary,
  SpinChanceGrantRecord,
  OrderRecord,
  PaymentAccount,
  PromoSlide,
  RechargeRecord,
  ReferralRecord,
  ReferralSettings,
  TicketPackId,
  SavedGameId,
  ServerRegion,
  ShopSettings,
  SpinWheelSegment,
  SpinWheelSettings,
  TelegramWebhookStatus,
  TopReferrerSummary,
  UserAccount,
  UserWarningLevel,
  UserWarningRecord,
  VipClaimRecord,
  VipTier,
  WalletHistoryRecord,
  GiftCodeFormInput,
  GiftCodeRecord,
  GiftCodeRedemptionRecord,
} from '../types/store';
import {
  DEFAULT_REFERRAL_SETTINGS,
  captureRefCodeFromUrl,
  emptyCustomerReferralStats,
  generateReferralCode,
  normalizeReferralCode,
  sanitizeReferralSettings,
} from '../utils/referral';
import {
  DEFAULT_BAN_REASON,
  findActiveBanInList,
  formatAccountBannedMessage,
  matchesBannedRecord,
} from '../utils/ban';
import {
  DEFAULT_WARNING_REASON,
  filterActiveWarningsForUser,
  matchesWarningRecord,
  normalizeWarningLevel,
} from '../utils/warning';
import { hashSecret, sanitizeMediaUrl, verifySecret } from '../utils/crypto';
import { normalizePhone } from '../utils/phone';
import {
  DEFAULT_SPIN_WHEEL_SETTINGS,
  computeSpinEligibility,
  computeTodayApprovedDepositMmk,
  getMyanmarDateKey,
  resolveSpinWheelSettings,
  selectSpinWheelWinner,
} from '../utils/spinWheel';
import {
  DEFAULT_VIP_TIERS,
  belongsToUser,
  calculateVipDiscount,
  computeCustomerVipSummary,
  resolveVipTiers,
} from '../utils/vip';
import {
  DEFAULT_CLASSIC_THEME_HEX,
  normalizeStoreThemeHex,
} from '../utils/storeTheme';
import {
  DEFAULT_MAIN_BANNER,
  resolveMainBannerSettings,
  resolveNewsEvents,
} from '../utils/newsAndBanner';
import {
  DEFAULT_SEASONAL_MANAGER_SETTINGS,
  resolveSeasonalManagerSettings,
} from '../utils/seasonalOverlay';
import { sanitizeAvatarPresets } from '../utils/avatars';
import {
  DEFAULT_GAMES_HUB_SETTINGS,
  MAX_GAME_REWARD_MMK,
  sanitizeGamesHubSettings,
} from '../utils/gamesHub';
import {
  getDefaultLabelsForInputMode,
  resolveGameInputConfig,
} from '../utils/gameInput';
import { captureAppError } from '../utils/errorCapture';

const STORAGE_KEYS = {
  user: 'yanyan_user_v1',
  wallet: 'yanyan_wallet_mmk_v1',
  savedIds: 'yanyan_saved_ids_v1',
  orders: 'yanyan_orders_v1',
  recharges: 'yanyan_recharges_v1',
  messages: 'yanyan_messages_v1',
  orderCounter: 'yanyan_order_counter_v1',
  rechargeCounter: 'yanyan_recharge_counter_v1',
  shopSettings: 'yanyan_shop_settings_v1',
  gamesCatalog: 'yanyan_games_catalog_v1',
  paymentAccounts: 'yanyan_payment_accounts_v1',
  promoSlides: 'yanyan_promo_slides_v1',
  vipClaims: 'yanyan_vip_claims_v1',
  spinUsage: 'yanyan_spin_usage_v1',
  bannedUsers: 'yanyan_banned_users_v1',
  userWarnings: 'yanyan_user_warnings_v1',
  legacyAdminPin: 'yanyan_admin_pin_v1',
};

const DEFAULT_ADMIN_PIN = '1234';

const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  shopName: SHOP_CONTACT.brandName,
  shopTagline: SHOP_CONTACT.brandTagline,
  shopBio: 'Instant Delivery · 24/7 MMK Top-Up',
  bgColor: DEFAULT_CLASSIC_THEME_HEX,
  supportContact: {
    phone: SHOP_CONTACT.phone,
    phoneEnabled: true,
    viber: SHOP_CONTACT.viber,
    viberEnabled: true,
    facebookLabel: SHOP_CONTACT.facebookLabel,
    facebookUrl: SHOP_CONTACT.facebookUrl,
    facebookEnabled: true,
    hours: SHOP_CONTACT.hours,
    extraChannels: [],
  },
  vipLevels: DEFAULT_VIP_TIERS,
  spinWheel: DEFAULT_SPIN_WHEEL_SETTINGS,
  mainBanner: DEFAULT_MAIN_BANNER,
  newsEvents: resolveNewsEvents(),
  seasonalManager: DEFAULT_SEASONAL_MANAGER_SETTINGS,
  avatarPresets: [],
  referralSettings: DEFAULT_REFERRAL_SETTINGS,
  gamesHubSettings: DEFAULT_GAMES_HUB_SETTINGS,
};

function readArrayStorage<T>(key: string, fallback: T[]): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

function readRecordStorage<T>(key: string, fallback: Record<string, T>): Record<string, T> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, T>)
      : fallback;
  } catch {
    return fallback;
  }
}

function readObjectStorage<T extends object>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as T)
      : fallback;
  } catch {
    return fallback;
  }
}

function readNumberStorage(key: string, fallback: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = Number(JSON.parse(raw));
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function normalizeGamesList(list: GameItem[]): GameItem[] {
  return (Array.isArray(list) ? list : GAMES_CATALOG)
    .filter((g): g is GameItem => Boolean(g && typeof g === 'object'))
    .map((g) => {
      const resolvedInput = resolveGameInputConfig(g);
      return {
        ...g,
        title: g.title || 'Game',
        shortTitle: g.shortTitle || g.title || 'Game',
        subtitle: g.subtitle || '',
        currencyName: g.currencyName || 'Coins',
        inputMode: resolvedInput.inputMode,
        lookupCode: resolvedInput.lookupCode,
        hasServerId: resolvedInput.showServerInput,
        idLabel: resolvedInput.primaryLabel,
        idPlaceholder: resolvedInput.primaryPlaceholder,
        serverIdLabel: resolvedInput.showServerInput
          ? resolvedInput.serverLabel
          : g.serverIdLabel,
        serverIdPlaceholder: resolvedInput.showServerInput
          ? resolvedInput.serverPlaceholder
          : g.serverIdPlaceholder,
        sectionHeadings: Array.isArray(g.sectionHeadings)
          ? Array.from(
              new Set(
                g.sectionHeadings
                  .filter((h): h is string => typeof h === 'string')
                  .map((h) => h.trim())
                  .filter(Boolean),
              ),
            )
          : undefined,
        packages: {
          Global: Array.isArray(g.packages?.Global) ? g.packages.Global : [],
          Myanmar: Array.isArray(g.packages?.Myanmar) ? g.packages.Myanmar : [],
        },
      };
    });
}

function normalizePaymentAccountsList(list: PaymentAccount[]): PaymentAccount[] {
  return (Array.isArray(list) ? list : PAYMENT_ACCOUNTS)
    .filter((p): p is PaymentAccount => Boolean(p && typeof p === 'object'))
    .map((p) => {
      const rawObj = p as unknown as Record<string, unknown>;
      const rawLogo =
        typeof rawObj.logoUrl === 'string'
          ? rawObj.logoUrl
          : typeof rawObj.logo_url === 'string'
            ? rawObj.logo_url
            : undefined;
      const cleanLogo = sanitizeMediaUrl(rawLogo);
      return {
        ...p,
        provider: p.provider || 'Payment',
        accountNumber: p.accountNumber || '',
        accountName: p.accountName || '',
        shortCode: p.shortCode || 'PAY',
        guideSteps: Array.isArray(p.guideSteps) ? p.guideSteps : [],
        ...(cleanLogo ? { logoUrl: cleanLogo } : { logoUrl: undefined }),
      };
    });
}

const lastSerializedStorageMap = new Map<string, string>();
const pendingStorageTimers = new Map<string, number>();
const pendingStoragePayloads = new Map<string, string>();
let storageFlushBound = false;

function flushPendingStorageWrites(): void {
  pendingStorageTimers.forEach((timerId) => {
    window.clearTimeout(timerId);
  });
  pendingStorageTimers.clear();
  pendingStoragePayloads.forEach((serialized, key) => {
    try {
      window.localStorage.setItem(key, serialized);
      lastSerializedStorageMap.set(key, serialized);
    } catch {
      // Ignore storage quota errors gracefully
    }
  });
  pendingStoragePayloads.clear();
}

function writeStorage<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  if (!storageFlushBound) {
    storageFlushBound = true;
    window.addEventListener('pagehide', flushPendingStorageWrites);
    window.addEventListener('beforeunload', flushPendingStorageWrites);
  }
  try {
    const serialized = JSON.stringify(value);
    if (lastSerializedStorageMap.get(key) === serialized) return;
    if (!lastSerializedStorageMap.has(key)) {
      const existing = window.localStorage.getItem(key);
      if (existing === serialized) {
        lastSerializedStorageMap.set(key, serialized);
        return;
      }
    }
    pendingStoragePayloads.set(key, serialized);
    const existingTimer = pendingStorageTimers.get(key);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
    }
    const timerId = window.setTimeout(() => {
      pendingStorageTimers.delete(key);
      const nextPayload = pendingStoragePayloads.get(key);
      pendingStoragePayloads.delete(key);
      if (nextPayload === undefined) return;
      try {
        window.localStorage.setItem(key, nextPayload);
        lastSerializedStorageMap.set(key, nextPayload);
      } catch {
        // Ignore storage quota errors gracefully
      }
    }, 250);
    pendingStorageTimers.set(key, timerId);
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function filterMessagesForAccount(
  list: InboxMessage[],
  activeUser: UserAccount | null,
): InboxMessage[] {
  return (Array.isArray(list) ? list : []).filter((msg) => {
    if (!msg) return false;
    if (msg.kind === 'system') {
      return (
        msg.id.startsWith('msg-welcome') ||
        (activeUser ? msg.userId === activeUser.userId : false)
      );
    }
    if (!activeUser) {
      return !isSupabaseConfigured && !msg.userId;
    }
    return msg.userId === activeUser.userId;
  });
}

function writeScopedArrayStorage<
  T extends { userId?: string; userPhone?: string; userEmail?: string; id?: string },
>(key: string, items: T[], activeUser: UserAccount | null): void {
  if (isSupabaseConfigured) {
    if (!activeUser) return;
    writeStorage(key, items);
    return;
  }
  const existing = readArrayStorage<T>(key, []);
  const otherUsersItems = activeUser
    ? existing.filter((item) => item && !belongsToUser(item, activeUser))
    : existing.filter((item) => item && Boolean(item.userId || item.userPhone || item.userEmail));
  const merged = [...items, ...otherUsersItems];
  const seenIds = new Set<string>();
  const deduped = merged.filter((item) => {
    if (!item) return false;
    if (!item.id) return true;
    if (seenIds.has(item.id)) return false;
    seenIds.add(item.id);
    return true;
  });
  writeStorage(key, deduped);
}

function writeScopedMessagesStorage(
  items: InboxMessage[],
  activeUser: UserAccount | null,
): void {
  if (isSupabaseConfigured) {
    if (!activeUser) return;
    writeStorage(STORAGE_KEYS.messages, items);
    return;
  }
  const existing = readArrayStorage<InboxMessage>(STORAGE_KEYS.messages, []);
  const otherUsersMessages = existing.filter((msg) => {
    if (!msg || msg.id.startsWith('msg-welcome')) return false;
    if (activeUser) {
      return Boolean(msg.userId && msg.userId !== activeUser.userId);
    }
    return Boolean(msg.userId);
  });
  const merged = [...items, ...otherUsersMessages];
  const seenIds = new Set<string>();
  const deduped = merged.filter((msg) => {
    if (!msg) return false;
    if (!msg.id) return true;
    if (seenIds.has(msg.id)) return false;
    seenIds.add(msg.id);
    return true;
  });
  writeStorage(STORAGE_KEYS.messages, deduped);
}

function formatNow(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

function sanitizeStoredRechargesForCache(list: RechargeRecord[]): RechargeRecord[] {
  if (!Array.isArray(list)) return [];
  // Never store giant base64 strings in localStorage when a cloud URL exists or size is huge
  return list.map((item) => {
    if (
      item &&
      item.screenshotPreview &&
      item.screenshotPreview.startsWith('data:image/') &&
      isSupabaseConfigured
    ) {
      return { ...item, screenshotPreview: undefined };
    }
    return item;
  });
}

export function useStoreState() {
  const [user, setUser] = useState<UserAccount | null>(() => {
    const stored = readObjectStorage<Partial<UserAccount>>(STORAGE_KEYS.user, {});
    if (!stored || !stored.phone || !stored.name || !stored.email) return null;
    return {
      userId: stored.userId || deriveUserIdFromPhone(stored.phone),
      name: String(stored.name),
      phone: String(stored.phone),
      email: String(stored.email),
      verifiedAt: stored.verifiedAt || new Date().toISOString(),
      lastLoginAt: stored.lastLoginAt,
      ...(typeof stored.avatarId === 'string' && stored.avatarId.trim()
        ? { avatarId: stored.avatarId.trim() }
        : {}),
      ...(sanitizeMediaUrl(stored.avatarUrl)
        ? { avatarUrl: sanitizeMediaUrl(stored.avatarUrl) }
        : {}),
    };
  });
  const [walletBalance, setWalletBalance] = useState<number>(() =>
    !isSupabaseConfigured && user ? readNumberStorage(STORAGE_KEYS.wallet, 0) : 0,
  );
  const [savedIds, setSavedIds] = useState<Record<string, SavedGameId>>(() =>
    readRecordStorage<SavedGameId>(STORAGE_KEYS.savedIds, {}),
  );
  const [orders, setOrders] = useState<OrderRecord[]>(() => {
    if (!user) return [];
    return readArrayStorage<OrderRecord>(STORAGE_KEYS.orders, []).filter((ord) =>
      belongsToUser(ord, user),
    );
  });
  const [recharges, setRecharges] = useState<RechargeRecord[]>(() => {
    if (!user) return [];
    return readArrayStorage<RechargeRecord>(STORAGE_KEYS.recharges, []).filter((rec) =>
      belongsToUser(rec, user),
    );
  });
  const [messages, setMessages] = useState<InboxMessage[]>(() => {
    const stored = readArrayStorage<InboxMessage>(
      STORAGE_KEYS.messages,
      INITIAL_INBOX_MESSAGES,
    );
    return filterMessagesForAccount(stored, user);
  });
  const [orderCounter, setOrderCounter] = useState<number>(() =>
    readNumberStorage(STORAGE_KEYS.orderCounter, 0),
  );
  const [rechargeCounter, setRechargeCounter] = useState<number>(() =>
    readNumberStorage(STORAGE_KEYS.rechargeCounter, 0),
  );
  const [shopSettings, setShopSettings] = useState<ShopSettings>(() => {
    const stored = readObjectStorage<Partial<ShopSettings>>(
      STORAGE_KEYS.shopSettings,
      DEFAULT_SHOP_SETTINGS,
    );
    return {
      ...DEFAULT_SHOP_SETTINGS,
      ...stored,
      shopName: stored.shopName || DEFAULT_SHOP_SETTINGS.shopName,
      shopTagline: stored.shopTagline || DEFAULT_SHOP_SETTINGS.shopTagline,
      shopBio: stored.shopBio || DEFAULT_SHOP_SETTINGS.shopBio,
      bgColor: normalizeStoreThemeHex(stored.bgColor),
      vipLevels: resolveVipTiers(stored.vipLevels),
      spinWheel: resolveSpinWheelSettings(stored.spinWheel),
      seasonalManager: resolveSeasonalManagerSettings(stored.seasonalManager),
      avatarPresets: sanitizeAvatarPresets(stored.avatarPresets),
      referralSettings: sanitizeReferralSettings(stored.referralSettings),
      gamesHubSettings: sanitizeGamesHubSettings(stored.gamesHubSettings),
    };
  });
  const [games, setGames] = useState<GameItem[]>(() =>
    normalizeGamesList(readArrayStorage<GameItem>(STORAGE_KEYS.gamesCatalog, GAMES_CATALOG)),
  );
  const [paymentAccounts, setPaymentAccounts] = useState<PaymentAccount[]>(() =>
    normalizePaymentAccountsList(
      readArrayStorage<PaymentAccount>(STORAGE_KEYS.paymentAccounts, PAYMENT_ACCOUNTS),
    ),
  );
  const [promoSlides, setPromoSlides] = useState<PromoSlide[]>(() =>
    readArrayStorage<PromoSlide>(STORAGE_KEYS.promoSlides, PROMO_SLIDES),
  );
  const [vipClaims, setVipClaims] = useState<VipClaimRecord[]>(() => {
    if (!user) return [];
    return readArrayStorage<VipClaimRecord>(STORAGE_KEYS.vipClaims, []).filter((claim) =>
      belongsToUser(claim, user),
    );
  });
  const [adminOrders, setAdminOrders] = useState<OrderRecord[]>([]);
  const [adminRecharges, setAdminRecharges] = useState<RechargeRecord[]>([]);
  const [adminVipClaims, setAdminVipClaims] = useState<VipClaimRecord[]>([]);
  const [adminReferrals, setAdminReferrals] = useState<ReferralRecord[]>([]);
  const [adminTopReferrers, setAdminTopReferrers] = useState<TopReferrerSummary[]>([]);
  const [referralCode, setReferralCode] = useState<string>('');
  const [referredBy, setReferredBy] = useState<string | null>(null);
  const [customerReferrals, setCustomerReferrals] = useState<ReferralRecord[]>([]);
  const [referralStats, setReferralStats] = useState(emptyCustomerReferralStats);
  const [referralWalletHistory, setReferralWalletHistory] = useState<WalletHistoryRecord[]>([]);
  const [isLoadingReferrals, setIsLoadingReferrals] = useState(false);
  const [referralError, setReferralError] = useState<string | null>(null);
  const [adminSyncError, setAdminSyncError] = useState<string | null>(null);
  const [adminServiceRoleConfigured, setAdminServiceRoleConfigured] = useState(true);
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(false);
  const [adminBannedUsers, setAdminBannedUsers] = useState<BannedUserRecord[]>(() =>
    isSupabaseConfigured
      ? []
      : readArrayStorage<BannedUserRecord>(STORAGE_KEYS.bannedUsers, []).filter(
          (b) => b && b.isActive,
        ),
  );
  const [banStatus, setBanStatus] = useState<BannedUserRecord | null>(() =>
    !isSupabaseConfigured && user
      ? findActiveBanInList(
          readArrayStorage<BannedUserRecord>(STORAGE_KEYS.bannedUsers, []),
          user,
        )
      : null,
  );
  const [adminUserWarnings, setAdminUserWarnings] = useState<UserWarningRecord[]>(() =>
    isSupabaseConfigured
      ? []
      : readArrayStorage<UserWarningRecord>(STORAGE_KEYS.userWarnings, []).filter(
          (w) => w && w.isActive,
        ),
  );
  const [adminCustomerWallets, setAdminCustomerWallets] = useState<CustomerWalletRecord[]>([]);
  const [userWarnings, setUserWarnings] = useState<UserWarningRecord[]>(() =>
    !isSupabaseConfigured && user
      ? filterActiveWarningsForUser(
          readArrayStorage<UserWarningRecord>(STORAGE_KEYS.userWarnings, []),
          user,
        )
      : [],
  );
  const [spinUsageState, setSpinUsageState] = useState<{
    dateKey: string;
    counts: Record<string, { count: number; lastAt: string }>;
  }>(() =>
    readObjectStorage(STORAGE_KEYS.spinUsage, {
      dateKey: getMyanmarDateKey(),
      counts: {},
    }),
  );
  const [currentMyanmarDayKey, setCurrentMyanmarDayKey] = useState<string>(() =>
    getMyanmarDateKey(),
  );
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [ticketBalance, setTicketBalance] = useState(0);
  const [spinChanceBalance, setSpinChanceBalance] = useState(0);
  const [gameSessions, setGameSessions] = useState<GameSessionSummary[]>([]);
  const [hubSpinHistory, setHubSpinHistory] = useState<HubSpinHistoryRecord[]>([]);
  const [hubSpinSegments, setHubSpinSegments] = useState<HubSpinSegment[] | undefined>(undefined);
  const [serverLuckySpinStatus, setServerLuckySpinStatus] =
    useState<ServerLuckySpinStatus | null>(null);
  const [isLoadingGames, setIsLoadingGames] = useState(false);
  const [gamesSchemaNeedsMigration, setGamesSchemaNeedsMigration] = useState(false);

  const effectiveBanStatus = useMemo(() => {
    if (!user) return null;
    if (isSupabaseConfigured) return banStatus;
    return banStatus || findActiveBanInList(adminBannedUsers, user);
  }, [adminBannedUsers, banStatus, user]);

  const effectiveUserWarnings = useMemo(() => {
    if (!user) return [];
    if (isSupabaseConfigured) return userWarnings.filter((w) => w.isActive);
    return filterActiveWarningsForUser(adminUserWarnings, user);
  }, [adminUserWarnings, user, userWarnings]);

  const adminPinRef = useRef<string | null>(null);

  const latestRef = useRef({
    shopSettings,
    games,
    paymentAccounts,
    promoSlides,
    user,
    orders,
    recharges,
    vipClaims,
    adminOrders,
    adminRecharges,
    banStatus: effectiveBanStatus,
  });
  latestRef.current = {
    shopSettings,
    games,
    paymentAccounts,
    promoSlides,
    user,
    orders,
    recharges,
    vipClaims,
    adminOrders,
    adminRecharges,
    banStatus: effectiveBanStatus,
  };

  const recentlyLocalOrderIdsRef = useRef<Set<string>>(new Set());
  const recentlyLocalRechargeIdsRef = useRef<Set<string>>(new Set());
  const rechargeSubmitInFlightRef = useRef<boolean>(false);
  const addWalletInFlightIdsRef = useRef<Set<string>>(new Set());
  const referralApplyInFlightRef = useRef<boolean>(false);
  const referralClaimInFlightRef = useRef<boolean>(false);
  const completedLocalAdjustmentIdsRef = useRef<Set<string>>(new Set());
  const spinAnimatingUntilRef = useRef<number>(0);
  const realtimeRefreshTimerRef = useRef<number | null>(null);
  const inFlightRefreshRef = useRef<Promise<boolean> | null>(null);
  const pendingForceRefreshRef = useRef<{ user?: UserAccount | string | null } | null>(null);
  const inFlightAdminRefreshRef = useRef<Promise<boolean> | null>(null);
  const lastAvatarLocalWriteRef = useRef<number>(0);
  const lastCloudSyncAtRef = useRef<number>(0);

  // Migrate any legacy plain-text Admin PIN into PBKDF2 hash and remove legacy key
  useEffect(() => {
    const migrateLegacyPin = async () => {
      try {
        const legacyRaw = window.localStorage.getItem(STORAGE_KEYS.legacyAdminPin);
        if (!legacyRaw) return;
        const parsed = JSON.parse(legacyRaw) as string;
        window.localStorage.removeItem(STORAGE_KEYS.legacyAdminPin);
        if (typeof parsed === 'string' && parsed.trim().length >= 4 && !shopSettings.adminPinHash) {
          const hashed = await hashSecret(parsed.trim());
          setShopSettings((prev) => ({ ...prev, adminPinHash: hashed }));
        }
      } catch {
        window.localStorage.removeItem(STORAGE_KEYS.legacyAdminPin);
      }
    };
    void migrateLegacyPin();
  }, [shopSettings.adminPinHash]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.user, user);
  }, [user]);

  useEffect(() => {
    if (isSupabaseConfigured) {
      // Never persist stale wallet cache in cloud mode; DB is the sole source of truth.
      return;
    }
    writeStorage(STORAGE_KEYS.wallet, walletBalance);
  }, [user, walletBalance]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.savedIds, savedIds);
  }, [savedIds]);

  useEffect(() => {
    writeScopedArrayStorage(STORAGE_KEYS.orders, orders, user);
  }, [orders, user]);

  useEffect(() => {
    writeScopedArrayStorage(
      STORAGE_KEYS.recharges,
      sanitizeStoredRechargesForCache(recharges),
      user,
    );
  }, [recharges, user]);

  useEffect(() => {
    writeScopedMessagesStorage(messages, user);
  }, [messages, user]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.orderCounter, orderCounter);
  }, [orderCounter]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.rechargeCounter, rechargeCounter);
  }, [rechargeCounter]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.shopSettings, shopSettings);
  }, [shopSettings]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.gamesCatalog, games);
  }, [games]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.paymentAccounts, paymentAccounts);
  }, [paymentAccounts]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.promoSlides, promoSlides);
  }, [promoSlides]);

  useEffect(() => {
    writeScopedArrayStorage(STORAGE_KEYS.vipClaims, vipClaims, user);
  }, [vipClaims, user]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.spinUsage, spinUsageState);
  }, [spinUsageState]);

  const refreshCloudData = useCallback(
    async (
      explicitUser?: UserAccount | string | null,
      options?: { silent?: boolean; force?: boolean },
    ): Promise<boolean> => {
      if (!isSupabaseConfigured) return false;
      if (inFlightRefreshRef.current) {
        if (options?.force) {
          // Remember that a forced refresh was requested while the previous one was in flight
          // so login / recharge approve / realtime events are never dropped or served stale data.
          pendingForceRefreshRef.current = { user: explicitUser };
        }
        return inFlightRefreshRef.current;
      }
      const silent = Boolean(options?.silent);
      const nowMs = Date.now();
      if (silent && !options?.force && nowMs - lastCloudSyncAtRef.current < 900) {
        return true;
      }
      lastCloudSyncAtRef.current = nowMs;
      if (!silent) {
        setIsSyncingCloud(true);
      }

      const task = (async () => {
        try {
          let targetUser: UserAccount | null = null;
          if (explicitUser === null) {
            targetUser = null;
          } else if (typeof explicitUser === 'string') {
            const current = latestRef.current.user;
            targetUser =
              current && current.userId === explicitUser
                ? current
                : {
                    userId: explicitUser,
                    name: '',
                    phone: '',
                    email: '',
                    verifiedAt: '',
                  };
          } else if (explicitUser && typeof explicitUser === 'object') {
            targetUser = explicitUser;
          } else {
            targetUser = latestRef.current.user;
          }

          const snapshot = await fetchCloudSnapshot(targetUser, {
            skipSettingsCache: !silent,
          });
          if (!snapshot) return false;

          if (snapshot.shopSettings) {
            setShopSettings((prev) => ({
              ...prev,
              ...snapshot.shopSettings,
              shopName: snapshot.shopSettings?.shopName || prev.shopName,
              shopTagline: snapshot.shopSettings?.shopTagline || prev.shopTagline,
              shopBio: snapshot.shopSettings?.shopBio || prev.shopBio,
              bgColor: snapshot.shopSettings?.bgColor
                ? normalizeStoreThemeHex(snapshot.shopSettings.bgColor)
                : prev.bgColor,
              supportContact: snapshot.shopSettings?.supportContact || prev.supportContact,
              vipLevels:
                snapshot.shopSettings?.vipLevels !== undefined
                  ? resolveVipTiers(snapshot.shopSettings.vipLevels)
                  : resolveVipTiers(prev.vipLevels),
              spinWheel:
                snapshot.shopSettings?.spinWheel !== undefined
                  ? resolveSpinWheelSettings(snapshot.shopSettings.spinWheel)
                  : resolveSpinWheelSettings(prev.spinWheel),
              mainBanner:
                snapshot.shopSettings?.mainBanner !== undefined
                  ? resolveMainBannerSettings(snapshot.shopSettings.mainBanner)
                  : resolveMainBannerSettings(prev.mainBanner),
              newsEvents:
                snapshot.shopSettings?.newsEvents !== undefined
                  ? resolveNewsEvents(snapshot.shopSettings.newsEvents)
                  : resolveNewsEvents(prev.newsEvents),
              seasonalManager:
                snapshot.shopSettings?.seasonalManager !== undefined
                  ? resolveSeasonalManagerSettings(snapshot.shopSettings.seasonalManager)
                  : resolveSeasonalManagerSettings(prev.seasonalManager),
              avatarPresets:
                snapshot.shopSettings?.avatarPresets !== undefined
                  ? sanitizeAvatarPresets(snapshot.shopSettings.avatarPresets)
                  : sanitizeAvatarPresets(prev.avatarPresets),
              referralSettings:
                snapshot.shopSettings?.referralSettings !== undefined
                  ? sanitizeReferralSettings(snapshot.shopSettings.referralSettings)
                  : sanitizeReferralSettings(prev.referralSettings),
              gamesHubSettings:
                snapshot.shopSettings?.gamesHubSettings !== undefined
                  ? sanitizeGamesHubSettings(snapshot.shopSettings.gamesHubSettings)
                  : sanitizeGamesHubSettings(prev.gamesHubSettings),
            }));
          }
          if (Array.isArray(snapshot.games)) setGames(normalizeGamesList(snapshot.games));
          if (Array.isArray(snapshot.paymentAccounts)) {
            setPaymentAccounts(normalizePaymentAccountsList(snapshot.paymentAccounts));
          }
          if (Array.isArray(snapshot.promoSlides)) setPromoSlides(snapshot.promoSlides);

          // Discard stale customer-scoped snapshot if the signed-in account changed mid-flight
          const expectedUserId = targetUser?.userId || null;
          const activeUserId = latestRef.current.user?.userId || null;
          if (expectedUserId !== activeUserId) {
            return true;
          }

          if (
            targetUser &&
            snapshot.hasAuthenticatedSession &&
            snapshot.userAvatar &&
            Date.now() - lastAvatarLocalWriteRef.current > 4000
          ) {
            const cloudAvatarId = snapshot.userAvatar.avatarId;
            const cloudAvatarUrl = snapshot.userAvatar.avatarUrl;
            setUser((prev) => {
              if (!prev || prev.userId !== targetUser.userId) return prev;
              if (
                prev.avatarId === cloudAvatarId &&
                prev.avatarUrl === cloudAvatarUrl
              ) {
                return prev;
              }
              const nextUser: UserAccount = { ...prev };
              if (cloudAvatarId) {
                nextUser.avatarId = cloudAvatarId;
              } else {
                delete nextUser.avatarId;
              }
              if (cloudAvatarUrl) {
                nextUser.avatarUrl = cloudAvatarUrl;
              } else {
                delete nextUser.avatarUrl;
              }
              return nextUser;
            });
          }

          const nextWarnings = Array.isArray(snapshot.warnings)
            ? snapshot.warnings.filter((w) => w && w.isActive)
            : [];
          setUserWarnings(nextWarnings);
          setBanStatus(snapshot.banStatus || null);

          // If a customer is signed in locally, never wipe persisted/cached orders & recharges
          // while the Supabase Auth session is still hydrating or temporarily unauthenticated.
          if (targetUser && snapshot.hasAuthenticatedSession === false) {
            return true;
          }

          const rawNextOrders = Array.isArray(snapshot.orders) ? snapshot.orders : [];
          const rawNextRecharges = Array.isArray(snapshot.recharges)
            ? snapshot.recharges
            : [];

          let nextOrders = rawNextOrders;
          if (targetUser && recentlyLocalOrderIdsRef.current.size > 0) {
            const seenOrderIds = new Set(rawNextOrders.map((o) => o.id));
            const preservedPendingOrders = latestRef.current.orders.filter(
              (o) =>
                o &&
                recentlyLocalOrderIdsRef.current.has(o.id) &&
                !seenOrderIds.has(o.id) &&
                belongsToUser(o, targetUser),
            );
            if (preservedPendingOrders.length > 0) {
              nextOrders = [...preservedPendingOrders, ...rawNextOrders];
            }
          }

          let nextRecharges = rawNextRecharges;
          if (targetUser && recentlyLocalRechargeIdsRef.current.size > 0) {
            const seenRechargeIds = new Set(rawNextRecharges.map((r) => r.id));
            const seenRechargeCodes = new Set(
              rawNextRecharges
                .map((r) => (r.rechargeNo || '').trim().toUpperCase())
                .filter(Boolean),
            );
            for (const rec of rawNextRecharges) {
              if (rec?.id && rec.status !== 'စစ်ဆေးဆဲ') {
                recentlyLocalRechargeIdsRef.current.delete(rec.id);
              }
            }
            const preservedPendingRecharges = latestRef.current.recharges.filter(
              (r) =>
                r &&
                r.status === 'စစ်ဆေးဆဲ' &&
                recentlyLocalRechargeIdsRef.current.has(r.id) &&
                !seenRechargeIds.has(r.id) &&
                !seenRechargeCodes.has((r.rechargeNo || '').trim().toUpperCase()) &&
                belongsToUser(r, targetUser),
            );
            if (preservedPendingRecharges.length > 0) {
              nextRecharges = [...preservedPendingRecharges, ...rawNextRecharges];
            }
          }

          setOrders(nextOrders);
          setRecharges(nextRecharges);
          setMessages((prev) =>
            syncInboxMessagesWithRecords({
              existingMessages: prev,
              orders: nextOrders,
              recharges: nextRecharges,
              warnings: nextWarnings,
              user: targetUser,
            }),
          );

          if (Array.isArray(snapshot.vipClaims)) setVipClaims(snapshot.vipClaims);
          const isSpinAnimating = Date.now() < spinAnimatingUntilRef.current;
          if (
            targetUser &&
            !isSpinAnimating &&
            typeof snapshot.userWalletBalance === 'number' &&
            Number.isFinite(snapshot.userWalletBalance)
          ) {
            const dbBalance = Math.max(0, Math.round(snapshot.userWalletBalance));
            // Always overwrite with verified DB balance — never add to or retain stale cache.
            setWalletBalance(dbBalance);
          }
          const uid = targetUser?.userId;
          if (uid && !isSpinAnimating && typeof snapshot.userSpinsUsedToday === 'number') {
            const todayKey = getMyanmarDateKey();
            const count = Math.max(0, snapshot.userSpinsUsedToday);
            setSpinUsageState((prev) => ({
              dateKey: todayKey,
              counts: {
                ...(prev.dateKey === todayKey ? prev.counts : {}),
                [uid]: {
                  count,
                  lastAt:
                    prev.dateKey === todayKey && prev.counts[uid]?.lastAt
                      ? prev.counts[uid].lastAt
                      : new Date().toISOString(),
                },
              },
            }));
          }
          return true;
        } catch {
          return false;
        } finally {
          inFlightRefreshRef.current = null;
          if (!silent) {
            setIsSyncingCloud(false);
          }
          if (pendingForceRefreshRef.current) {
            const next = pendingForceRefreshRef.current;
            pendingForceRefreshRef.current = null;
            void refreshCloudData(next.user ?? latestRef.current.user, {
              silent: true,
              force: true,
            });
          }
        }
      })();

      inFlightRefreshRef.current = task;
      return task;
    },
    [],
  );

  useEffect(() => {
    if (isSupabaseConfigured) {
      void refreshCloudData(latestRef.current.user ?? user?.userId, {
        silent: true,
        force: true,
      });
    }
  }, [refreshCloudData, user?.userId]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    const client = supabase;

    void client.auth
      .getSession()
      .then(({ data }) => {
        if (data?.session?.access_token) {
          void client.realtime.setAuth(data.session.access_token).catch(() => {});
        }
      })
      .catch(() => {});

    const { data: authListener } = client.auth.onAuthStateChange((event, session) => {
      if (session?.access_token) {
        void client.realtime.setAuth(session.access_token).catch(() => {});
      }
      if (
        (event === 'INITIAL_SESSION' ||
          event === 'SIGNED_IN' ||
          event === 'TOKEN_REFRESHED') &&
        session?.access_token &&
        latestRef.current.user
      ) {
        void refreshCloudData(latestRef.current.user, { silent: true, force: true });
      }
    });
    return () => {
      authListener?.subscription?.unsubscribe();
    };
  }, [refreshCloudData]);

  const hasPendingItems =
    (Array.isArray(recharges) ? recharges : []).some((r) => {
      const s = (r.status || '').trim().toLowerCase();
      return s === 'စစ်ဆေးဆဲ' || s === 'pending';
    }) ||
    (Array.isArray(orders) ? orders : []).some((o) => {
      const s = (o.status || '').trim().toLowerCase();
      return s === 'စစ်ဆေးဆဲ' || s === 'လုပ်ဆောင်နေပါသည်' || s === 'pending' || s === 'processing';
    });

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    const syncIfVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshCloudData(latestRef.current.user ?? user?.userId, {
          silent: true,
          force: true,
        });
      }
    };

    const scheduleRealtimeRefresh = (delayMs = 150) => {
      if (realtimeRefreshTimerRef.current !== null) {
        window.clearTimeout(realtimeRefreshTimerRef.current);
      }
      realtimeRefreshTimerRef.current = window.setTimeout(() => {
        realtimeRefreshTimerRef.current = null;
        void refreshCloudData(latestRef.current.user ?? user?.userId, {
          silent: true,
          force: true,
        });
      }, delayMs);
    };

    const onStorageSync = (event: StorageEvent) => {
      if (event.key === STORAGE_KEYS.shopSettings && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue) as ShopSettings;
          if (parsed && typeof parsed === 'object') {
            setShopSettings((prev) => ({
              ...prev,
              ...parsed,
              bgColor: normalizeStoreThemeHex(parsed.bgColor ?? prev.bgColor),
            }));
          }
        } catch {
          // Ignore malformed storage payload
        }
      }
    };

    window.addEventListener('focus', syncIfVisible);
    window.addEventListener('storage', onStorageSync);
    document.addEventListener('visibilitychange', syncIfVisible);

    const intervalMs = hasPendingItems ? 3000 : user?.userId ? 8000 : 20000;
    const timer = window.setInterval(syncIfVisible, intervalMs);

    const client = supabase;
    const realtimeChannel = client
      ? client
          .channel('yanyan_orders_recharges_realtime')
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'orders' },
            (payload) => {
              const row = payload?.new as { id?: string; status?: string } | undefined;
              if (
                row?.id &&
                recentlyLocalOrderIdsRef.current.has(row.id) &&
                (!row.status || row.status === 'စစ်ဆေးဆဲ')
              ) {
                return;
              }
              scheduleRealtimeRefresh(150);
            },
          )
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'recharges' },
            (payload) => {
              const row = payload?.new as { id?: string; status?: string } | undefined;
              if (
                row?.id &&
                recentlyLocalRechargeIdsRef.current.has(row.id) &&
                (!row.status || row.status === 'စစ်ဆေးဆဲ')
              ) {
                return;
              }
              scheduleRealtimeRefresh(150);
            },
          )
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'shop_settings' },
            () => {
              scheduleRealtimeRefresh(350);
            },
          )
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'banned_users' },
            () => {
              scheduleRealtimeRefresh(350);
            },
          )
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'user_warnings' },
            () => {
              scheduleRealtimeRefresh(350);
            },
          )
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'vip_claims' },
            () => {
              scheduleRealtimeRefresh(350);
            },
          )
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'users_activity' },
            () => {
              scheduleRealtimeRefresh(150);
            },
          )
          .subscribe()
      : null;

    return () => {
      window.removeEventListener('focus', syncIfVisible);
      window.removeEventListener('storage', onStorageSync);
      document.removeEventListener('visibilitychange', syncIfVisible);
      window.clearInterval(timer);
      if (realtimeRefreshTimerRef.current !== null) {
        window.clearTimeout(realtimeRefreshTimerRef.current);
        realtimeRefreshTimerRef.current = null;
      }
      if (client && realtimeChannel) {
        void client.removeChannel(realtimeChannel).catch(() => {});
      }
    };
  }, [hasPendingItems, refreshCloudData, user?.userId]);

  const pushSettingsSnapshotToCloud = useCallback(
    (overrides?: {
      shopSettings?: ShopSettings;
      games?: GameItem[];
      paymentAccounts?: PaymentAccount[];
      promoSlides?: PromoSlide[];
    }) => {
      if (!isSupabaseConfigured) return;
      const snap = {
        shopSettings: overrides?.shopSettings || latestRef.current.shopSettings,
        games: overrides?.games || latestRef.current.games,
        paymentAccounts: overrides?.paymentAccounts || latestRef.current.paymentAccounts,
        promoSlides: overrides?.promoSlides || latestRef.current.promoSlides,
      };
      void syncShopSettingsToCloud(snap).catch((err) => {
        captureAppError({
          source: 'supabase',
          action: 'Sync Shop Settings',
          message: 'Shop settings ကို Supabase သို့ သိမ်းဆည်းရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
          error: err,
        });
      });
    },
    [],
  );

  const refreshAdminSnapshot = useCallback(
    async (options?: { silent?: boolean }): Promise<boolean> => {
      const pin = adminPinRef.current;
      if (!pin) return false;
      if (!isSupabaseConfigured) {
        setAdminOrders(latestRef.current.orders);
        setAdminRecharges(latestRef.current.recharges);
        setAdminVipClaims(latestRef.current.vipClaims);
        setAdminBannedUsers(
          readArrayStorage<BannedUserRecord>(STORAGE_KEYS.bannedUsers, []).filter(
            (b) => b && b.isActive,
          ),
        );
        setAdminUserWarnings(
          readArrayStorage<UserWarningRecord>(STORAGE_KEYS.userWarnings, []).filter(
            (w) => w && w.isActive,
          ),
        );
        const currUser = latestRef.current.user;
        setAdminCustomerWallets(
          currUser
            ? [
                {
                  userId: currUser.userId,
                  userName: currUser.name,
                  userPhone: currUser.phone,
                  userEmail: currUser.email,
                  walletBalance: Math.max(0, Math.round(walletBalance)),
                  lastLoginAt: currUser.lastLoginAt,
                },
              ]
            : [],
        );
        setAdminSyncError(null);
        setAdminServiceRoleConfigured(true);
        return true;
      }

      if (inFlightAdminRefreshRef.current) {
        return inFlightAdminRefreshRef.current;
      }

      const silent = Boolean(options?.silent);
      if (!silent) {
        setIsSyncingCloud(true);
      }

      const task = (async () => {
        try {
          const res = await fetchAdminCloudSnapshot(pin);
          if (res.ok) {
            setAdminOrders(res.orders);
            setAdminRecharges(res.recharges);
            setAdminVipClaims(res.vipClaims);
            setAdminBannedUsers(res.bannedUsers || []);
            setAdminUserWarnings(res.userWarnings || []);
            setAdminCustomerWallets(res.customerWallets || []);
            if (Array.isArray(res.referrals)) setAdminReferrals(res.referrals);
            if (Array.isArray(res.topReferrers)) setAdminTopReferrers(res.topReferrers);
            if (res.referralSettings) {
              setShopSettings((prev) => ({
                ...prev,
                referralSettings: sanitizeReferralSettings(res.referralSettings),
              }));
            }
            setAdminSyncError(null);
            setAdminServiceRoleConfigured(res.serviceRoleConfigured !== false);
            return true;
          }
          const errMsg = res.error || 'Admin snapshot fetch failed';
          setAdminSyncError(errMsg);
          if (res.serviceRoleConfigured === false) {
            setAdminServiceRoleConfigured(false);
          }
          captureAppError({
            source: 'admin',
            action: 'Admin Cloud Snapshot Sync',
            message: errMsg,
            endpoint: '/api/admin/snapshot',
          });
          return false;
        } catch (err) {
          const errMsg =
            err instanceof Error ? err.message : 'Admin snapshot fetch failed';
          setAdminSyncError(errMsg);
          captureAppError({
            source: 'admin',
            action: 'Admin Cloud Snapshot Sync',
            error: err,
            message: errMsg,
            endpoint: '/api/admin/snapshot',
          });
          return false;
        } finally {
          inFlightAdminRefreshRef.current = null;
          if (!silent) {
            setIsSyncingCloud(false);
          }
        }
      })();

      inFlightAdminRefreshRef.current = task;
      return task;
    },
    [walletBalance],
  );

  useEffect(() => {
    if (!isSupabaseConfigured || !isAdminUnlocked) return;

    const syncAdminIfVisible = () => {
      if (document.visibilityState === 'visible' && adminPinRef.current) {
        void refreshAdminSnapshot({ silent: true });
      }
    };

    window.addEventListener('focus', syncAdminIfVisible);
    document.addEventListener('visibilitychange', syncAdminIfVisible);
    const adminPollTimer = window.setInterval(syncAdminIfVisible, 6000);

    return () => {
      window.removeEventListener('focus', syncAdminIfVisible);
      document.removeEventListener('visibilitychange', syncAdminIfVisible);
      window.clearInterval(adminPollTimer);
    };
  }, [isAdminUnlocked, refreshAdminSnapshot]);

  const unlockAdminSession = useCallback(
    async (pin: string): Promise<boolean> => {
      const clean = pin.trim();
      adminPinRef.current = clean;
      setIsAdminUnlocked(true);
      setAdminSyncError(null);
      const ok = await refreshAdminSnapshot();
      return ok;
    },
    [refreshAdminSnapshot],
  );

  const lockAdminSession = useCallback(() => {
    adminPinRef.current = null;
    setIsAdminUnlocked(false);
    setAdminSyncError(null);
    setAdminServiceRoleConfigured(true);
    setAdminOrders([]);
    setAdminRecharges([]);
    setAdminVipClaims([]);
    setAdminCustomerWallets([]);
    if (isSupabaseConfigured) {
      setAdminBannedUsers([]);
      setAdminUserWarnings([]);
    }
  }, []);

  const loginUser = useCallback(
    (account: UserAccount, cloudWalletBalance?: number) => {
      const prevUserId = latestRef.current.user?.userId;
      const accountChanged = prevUserId !== account.userId;
      const welcomeMsg: InboxMessage = {
        id: `msg-login-${Date.now()}`,
        title: `မင်္ဂလာပါ ${account.name}`,
        body: `Gmail (${account.email}) ဖြင့် အကောင့်အတည်ပြု ဝင်ရောက်ပြီးပါပြီ။ Recharge ပြုလုပ်ပြီး ဂိမ်းပစ္စည်းများ ဝယ်ယူနိုင်ပါပြီ။`,
        createdAt: formatNow(),
        read: false,
        kind: 'system',
        userId: account.userId,
      };

      latestRef.current.user = account;
      setUser(account);

      if (isSupabaseConfigured) {
        if (accountChanged) {
          setOrders([]);
          setRecharges([]);
          setVipClaims([]);
          setBanStatus(null);
          setUserWarnings([]);
          setWalletBalance(typeof cloudWalletBalance === 'number' ? cloudWalletBalance : 0);
          setMessages([welcomeMsg, ...INITIAL_INBOX_MESSAGES]);
        } else {
          if (typeof cloudWalletBalance === 'number') {
            setWalletBalance(cloudWalletBalance);
          }
          setMessages((prev) => [welcomeMsg, ...prev]);
        }
        void refreshCloudData(account, { silent: true, force: true });
        return;
      }

      // Offline fallback: restore only the signed-in account's preserved history
      const ownOrders = readArrayStorage<OrderRecord>(STORAGE_KEYS.orders, []).filter((ord) =>
        belongsToUser(ord, account),
      );
      const ownRecharges = readArrayStorage<RechargeRecord>(
        STORAGE_KEYS.recharges,
        [],
      ).filter((rec) => belongsToUser(rec, account));
      const ownVipClaims = readArrayStorage<VipClaimRecord>(
        STORAGE_KEYS.vipClaims,
        [],
      ).filter((claim) => belongsToUser(claim, account));
      const localWarnings = filterActiveWarningsForUser(
        readArrayStorage<UserWarningRecord>(STORAGE_KEYS.userWarnings, []),
        account,
      );
      const localBan = findActiveBanInList(
        readArrayStorage<BannedUserRecord>(STORAGE_KEYS.bannedUsers, []),
        account,
      );
      const ownStoredMsgs = filterMessagesForAccount(
        readArrayStorage<InboxMessage>(STORAGE_KEYS.messages, INITIAL_INBOX_MESSAGES),
        account,
      );

      setOrders(ownOrders);
      setRecharges(ownRecharges);
      setVipClaims(ownVipClaims);
      setBanStatus(localBan);
      setUserWarnings(localWarnings);
      if (accountChanged) {
        setWalletBalance(typeof cloudWalletBalance === 'number' ? cloudWalletBalance : 0);
      } else if (typeof cloudWalletBalance === 'number') {
        setWalletBalance(cloudWalletBalance);
      }
      setMessages(
        syncInboxMessagesWithRecords({
          existingMessages: [welcomeMsg, ...ownStoredMsgs],
          orders: ownOrders,
          recharges: ownRecharges,
          warnings: localWarnings,
          user: account,
        }),
      );
    },
    [refreshCloudData],
  );

  const logoutUser = useCallback(() => {
    latestRef.current.user = null;
    adminPinRef.current = null;
    setIsAdminUnlocked(false);
    setAdminSyncError(null);
    setAdminServiceRoleConfigured(true);
    setUser(null);
    setOrders([]);
    setRecharges([]);
    setVipClaims([]);
    setAdminOrders([]);
    setAdminRecharges([]);
    setAdminVipClaims([]);
    setAdminCustomerWallets([]);
    if (isSupabaseConfigured) {
      setAdminBannedUsers([]);
      setAdminUserWarnings([]);
    }
    setBanStatus(null);
    setUserWarnings([]);
    setMessages(INITIAL_INBOX_MESSAGES);
    setWalletBalance(0);
    if (isSupabaseConfigured) {
      // Clear only the device session cache; Supabase preserves every customer's full history
      try {
        window.localStorage.removeItem(STORAGE_KEYS.orders);
        window.localStorage.removeItem(STORAGE_KEYS.recharges);
        window.localStorage.removeItem(STORAGE_KEYS.vipClaims);
        window.localStorage.removeItem(STORAGE_KEYS.wallet);
        window.localStorage.removeItem(STORAGE_KEYS.messages);
      } catch {
        // Ignore storage removal errors
      }
      void supabase?.auth.signOut().catch(() => {});
    }
  }, []);

  const saveGameId = useCallback((gameId: string, userId: string, serverId?: string) => {
    setSavedIds((prev) => ({
      ...prev,
      [gameId]: {
        gameId,
        userId: userId.trim(),
        serverId: serverId?.trim() || undefined,
        updatedAt: formatNow(),
      },
    }));
  }, []);

  const removeSavedGameId = useCallback((gameId: string) => {
    setSavedIds((prev) => {
      const next = { ...prev };
      delete next[gameId];
      return next;
    });
  }, []);

  const vipLevels = useMemo(
    () => resolveVipTiers(shopSettings.vipLevels),
    [shopSettings.vipLevels],
  );

  const vipSummary = useMemo(
    () =>
      computeCustomerVipSummary({
        user,
        orders,
        vipTiers: vipLevels,
        vipClaims,
      }),
    [user, orders, vipLevels, vipClaims],
  );

  const currentVipTierRef = useRef<VipTier | null>(null);
  currentVipTierRef.current = vipSummary.currentTier;

  const placeOrder = useCallback(
    async (params: {
      gameId: string;
      gameTitle: string;
      serverRegion: ServerRegion;
      packageId: string;
      packageName: string;
      quantity: number;
      unitPriceMmk: number;
      gameUserId: string;
      gameServerId?: string;
      playerName?: string;
      inputMode?: GameInputMode;
      idLabel?: string;
      serverIdLabel?: string;
      onTelegramResult?: (result: TelegramNotifyResult) => void;
    }): Promise<OrderRecord | null> => {
      if (latestRef.current.banStatus?.isActive) {
        throw new Error(formatAccountBannedMessage(latestRef.current.banStatus.reason));
      }

      const originalPriceMmk = params.unitPriceMmk * params.quantity;
      const discountCalc = calculateVipDiscount(originalPriceMmk, currentVipTierRef.current);
      const totalPriceMmk = discountCalc.finalAmountMmk;
      if (walletBalance < totalPriceMmk) {
        return null;
      }

      const id = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const currentUser = latestRef.current.user;
      const createdAtFallback = formatNow();
      const cleanPlayerName =
        typeof params.playerName === 'string' && params.playerName.trim()
          ? params.playerName.trim()
          : undefined;

      const dispatchOrderTelegramInBackground = (orderRecord: OrderRecord) => {
        void notifyTelegramOrder({
          id: orderRecord.id,
          order_code: orderRecord.orderNo,
          user_id: orderRecord.userId ?? currentUser?.userId ?? null,
          user_name: orderRecord.userName ?? currentUser?.name ?? null,
          user_phone: orderRecord.userPhone ?? currentUser?.phone ?? null,
          user_email: orderRecord.userEmail ?? currentUser?.email ?? null,
          game_id: orderRecord.gameId,
          game_title: orderRecord.gameTitle,
          pack_id: orderRecord.packageId,
          pack_name: orderRecord.packageName,
          server_region: orderRecord.serverRegion,
          game_id_value: orderRecord.gameUserId,
          server_id_value: orderRecord.gameServerId ?? null,
          player_name: orderRecord.playerName ?? cleanPlayerName ?? null,
          input_mode: orderRecord.inputMode ?? params.inputMode ?? null,
          id_label: orderRecord.idLabel ?? params.idLabel ?? null,
          server_id_label: orderRecord.serverIdLabel ?? params.serverIdLabel ?? null,
          quantity: orderRecord.quantity,
          unit_amount: orderRecord.unitPriceMmk,
          original_amount: orderRecord.originalPriceMmk ?? null,
          discount_percent: orderRecord.discountPercent ?? 0,
          discount_amount: orderRecord.discountAmountMmk ?? 0,
          vip_level: orderRecord.vipLevelName ?? null,
          total_amount: orderRecord.totalPriceMmk,
          status: orderRecord.status,
          created_at: new Date().toISOString(),
        })
          .then((res) => {
            params.onTelegramResult?.(res);
          })
          .catch((err) => {
            params.onTelegramResult?.({
              ok: false,
              error: err instanceof Error ? err.message : 'Telegram notification failed',
            });
          });
      };

      if (isSupabaseConfigured) {
        const optimisticOrder: OrderRecord = {
          id,
          orderNo: '#...',
          userId: currentUser?.userId,
          userName: currentUser?.name,
          userPhone: currentUser?.phone,
          userEmail: currentUser?.email,
          gameId: params.gameId,
          gameTitle: params.gameTitle,
          serverRegion: params.serverRegion,
          packageId: params.packageId,
          packageName: params.packageName,
          quantity: params.quantity,
          unitPriceMmk: params.unitPriceMmk,
          originalPriceMmk:
            discountCalc.discountAmountMmk > 0 ? discountCalc.originalTotalMmk : undefined,
          discountPercent:
            discountCalc.discountPercent > 0 ? discountCalc.discountPercent : undefined,
          discountAmountMmk:
            discountCalc.discountAmountMmk > 0 ? discountCalc.discountAmountMmk : undefined,
          vipLevelName: discountCalc.vipLevelName ?? currentVipTierRef.current?.name,
          totalPriceMmk,
          gameUserId: params.gameUserId,
          gameServerId: params.gameServerId,
          playerName: cleanPlayerName,
          inputMode: params.inputMode,
          idLabel: params.idLabel,
          serverIdLabel: params.serverIdLabel,
          status: 'စစ်ဆေးဆဲ',
          createdAt: createdAtFallback,
        };

        recentlyLocalOrderIdsRef.current.add(id);
        window.setTimeout(() => recentlyLocalOrderIdsRef.current.delete(id), 15000);

        // Optimistic UI: immediately update wallet balance & prepend pending order
        const previousBalance = walletBalance;
        setWalletBalance((prev) => Math.max(0, prev - totalPriceMmk));
        setOrders((prev) => [optimisticOrder, ...prev]);

        let created: OrderRecord;
        try {
          created = await createCloudOrder({
            id,
            user: currentUser,
            gameId: params.gameId,
            gameTitle: params.gameTitle,
            serverRegion: params.serverRegion,
            packageId: params.packageId,
            packageName: params.packageName,
            quantity: params.quantity,
            unitPriceMmk: params.unitPriceMmk,
            originalPriceMmk:
              discountCalc.discountAmountMmk > 0 ? discountCalc.originalTotalMmk : undefined,
            discountPercent:
              discountCalc.discountPercent > 0 ? discountCalc.discountPercent : undefined,
            discountAmountMmk:
              discountCalc.discountAmountMmk > 0 ? discountCalc.discountAmountMmk : undefined,
            vipLevelName: discountCalc.vipLevelName ?? currentVipTierRef.current?.name,
            totalPriceMmk,
            gameUserId: params.gameUserId,
            gameServerId: params.gameServerId,
            playerName: cleanPlayerName,
          });
        } catch (err) {
          recentlyLocalOrderIdsRef.current.delete(id);
          setOrders((prev) => prev.filter((o) => o.id !== id));
          setWalletBalance(previousBalance);
          const errMsg = err instanceof Error ? err.message : '';
          if (/insufficient|လက်ကျန်ငွေ|balance/i.test(errMsg)) {
            void refreshCloudData(currentUser, { silent: true, force: true });
          }
          throw err;
        }

        const finalizedCreated: OrderRecord = {
          ...created,
          inputMode: created.inputMode ?? params.inputMode,
          idLabel: created.idLabel ?? params.idLabel,
          serverIdLabel: created.serverIdLabel ?? params.serverIdLabel,
        };

        setOrders((prev) =>
          prev.some((o) => o.id === id)
            ? prev.map((o) => (o.id === id ? finalizedCreated : o))
            : [finalizedCreated, ...prev],
        );
        setMessages((prev) => upsertOrderInboxMessage(prev, finalizedCreated));

        dispatchOrderTelegramInBackground(finalizedCreated);
        return finalizedCreated;
      }

      const nextCounter = orderCounter + 1;
      const orderNo = `#${String(nextCounter).padStart(4, '0')}`;

      const newOrder: OrderRecord = {
        id,
        orderNo,
        userId: currentUser?.userId,
        userName: currentUser?.name,
        userPhone: currentUser?.phone,
        userEmail: currentUser?.email,
        gameId: params.gameId,
        gameTitle: params.gameTitle,
        serverRegion: params.serverRegion,
        packageId: params.packageId,
        packageName: params.packageName,
        quantity: params.quantity,
        unitPriceMmk: params.unitPriceMmk,
        originalPriceMmk:
          discountCalc.discountAmountMmk > 0 ? discountCalc.originalTotalMmk : undefined,
        discountPercent:
          discountCalc.discountPercent > 0 ? discountCalc.discountPercent : undefined,
        discountAmountMmk:
          discountCalc.discountAmountMmk > 0 ? discountCalc.discountAmountMmk : undefined,
        vipLevelName: discountCalc.vipLevelName ?? currentVipTierRef.current?.name,
        totalPriceMmk,
        gameUserId: params.gameUserId,
        gameServerId: params.gameServerId,
        playerName: cleanPlayerName,
        inputMode: params.inputMode,
        idLabel: params.idLabel,
        serverIdLabel: params.serverIdLabel,
        status: 'စစ်ဆေးဆဲ',
        createdAt: createdAtFallback,
      };

      setOrderCounter(nextCounter);
      setWalletBalance((prev) => Math.max(0, prev - totalPriceMmk));
      setOrders((prev) => [newOrder, ...prev]);
      setMessages((prev) => upsertOrderInboxMessage(prev, newOrder));

      dispatchOrderTelegramInBackground(newOrder);
      return newOrder;
    },
    [orderCounter, walletBalance],
  );

  const approveOrder = useCallback(async (orderId: string) => {
    const target =
      latestRef.current.adminOrders.find((o) => o.id === orderId) ||
      latestRef.current.orders.find((o) => o.id === orderId);
    if (
      !target ||
      (target.status !== 'စစ်ဆေးဆဲ' && target.status !== 'လုပ်ဆောင်နေပါသည်')
    ) {
      return;
    }

    let updatedRecord: OrderRecord = { ...target, status: 'အတည်ပြုပြီး' };
    if (isSupabaseConfigured) {
      if (!adminPinRef.current) {
        throw new Error('Admin PIN session expired. Please unlock Admin Panel again.');
      }
      const apiRes = await performAdminCloudAction({
        adminPin: adminPinRef.current,
        action: 'approve_order',
        id: orderId,
      });
      if (!apiRes.ok || !apiRes.order) {
        if (apiRes.serviceRoleConfigured === false) {
          setAdminServiceRoleConfigured(false);
          setAdminSyncError(apiRes.error || 'Missing SUPABASE_SERVICE_ROLE_KEY');
        }
        const errMsg = apiRes.error || 'Order cannot be approved';
        captureAppError({
          source: 'admin',
          action: 'Approve Order',
          message: errMsg,
          endpoint: '/api/admin/action',
        });
        throw new Error(errMsg);
      }
      updatedRecord = apiRes.order;
    }

    setAdminOrders((prev) => prev.map((o) => (o.id === orderId ? updatedRecord : o)));
    setOrders((prev) => prev.map((o) => (o.id === orderId ? updatedRecord : o)));

    const currentUser = latestRef.current.user;
    if (!currentUser ? !updatedRecord.userId : belongsToUser(updatedRecord, currentUser)) {
      setMessages((msgs) => upsertOrderInboxMessage(msgs, updatedRecord));
    }
  }, []);

  const processOrder = useCallback(async (orderId: string) => {
    const target =
      latestRef.current.adminOrders.find((o) => o.id === orderId) ||
      latestRef.current.orders.find((o) => o.id === orderId);
    if (!target || target.status !== 'စစ်ဆေးဆဲ') {
      return;
    }

    let updatedRecord: OrderRecord = { ...target, status: 'လုပ်ဆောင်နေပါသည်' };
    if (isSupabaseConfigured) {
      if (!adminPinRef.current) {
        throw new Error('Admin PIN session expired. Please unlock Admin Panel again.');
      }
      const apiRes = await performAdminCloudAction({
        adminPin: adminPinRef.current,
        action: 'process_order',
        id: orderId,
      });
      if (!apiRes.ok || !apiRes.order) {
        if (apiRes.serviceRoleConfigured === false) {
          setAdminServiceRoleConfigured(false);
          setAdminSyncError(apiRes.error || 'Missing SUPABASE_SERVICE_ROLE_KEY');
        }
        const errMsg = apiRes.error || 'Order cannot be moved to processing';
        captureAppError({
          source: 'admin',
          action: 'Move Order to Processing',
          message: errMsg,
          endpoint: '/api/admin/action',
        });
        throw new Error(errMsg);
      }
      updatedRecord = apiRes.order;
    }

    setAdminOrders((prev) => prev.map((o) => (o.id === orderId ? updatedRecord : o)));
    setOrders((prev) => prev.map((o) => (o.id === orderId ? updatedRecord : o)));

    const currentUser = latestRef.current.user;
    if (!currentUser ? !updatedRecord.userId : belongsToUser(updatedRecord, currentUser)) {
      setMessages((msgs) => upsertOrderInboxMessage(msgs, updatedRecord));
    }
  }, []);

  const rejectOrder = useCallback(async (orderId: string, reason?: string) => {
    const target =
      latestRef.current.adminOrders.find((o) => o.id === orderId) ||
      latestRef.current.orders.find((o) => o.id === orderId);
    if (
      !target ||
      (target.status !== 'စစ်ဆေးဆဲ' && target.status !== 'လုပ်ဆောင်နေပါသည်')
    ) {
      return;
    }

    const trimmedReason = reason?.trim() || '';
    const defaultReason = 'Order ပယ်ဖျက်ပြီး Wallet ထဲသို့ ငွေပြန်အမ်းပြီးပါပြီ။';
    const savedNote = trimmedReason || defaultReason;

    let updatedRecord: OrderRecord = {
      ...target,
      status: 'ပယ်ဖျက်ပြီး',
      adminNote: savedNote,
    };

    if (isSupabaseConfigured) {
      if (!adminPinRef.current) {
        throw new Error('Admin PIN session expired. Please unlock Admin Panel again.');
      }
      const apiRes = await performAdminCloudAction({
        adminPin: adminPinRef.current,
        action: 'reject_order',
        id: orderId,
        reason: savedNote,
      });
      if (!apiRes.ok || !apiRes.order) {
        if (apiRes.serviceRoleConfigured === false) {
          setAdminServiceRoleConfigured(false);
          setAdminSyncError(apiRes.error || 'Missing SUPABASE_SERVICE_ROLE_KEY');
        }
        const errMsg = apiRes.error || 'Order cannot be rejected';
        captureAppError({
          source: 'admin',
          action: 'Reject Order',
          message: errMsg,
          endpoint: '/api/admin/action',
        });
        throw new Error(errMsg);
      }
      updatedRecord = apiRes.order;
    }

    setAdminOrders((prev) => prev.map((o) => (o.id === orderId ? updatedRecord : o)));
    setOrders((prev) => prev.map((o) => (o.id === orderId ? updatedRecord : o)));

    const currentUser = latestRef.current.user;
    const isCurrentCustomer = currentUser
      ? belongsToUser(updatedRecord, currentUser)
      : !updatedRecord.userId;

    if (isCurrentCustomer) {
      setMessages((msgs) => upsertOrderInboxMessage(msgs, updatedRecord));
      if (isSupabaseConfigured && currentUser) {
        void refreshCloudData(currentUser, { silent: true, force: true });
      } else {
        setWalletBalance((bal) => bal + updatedRecord.totalPriceMmk);
      }
    }
  }, [refreshCloudData]);

  const submitRecharge = useCallback(
    async (params: {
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
    }): Promise<RechargeRecord> => {
      if (latestRef.current.banStatus?.isActive) {
        throw new Error(formatAccountBannedMessage(latestRef.current.banStatus.reason));
      }

      if (rechargeSubmitInFlightRef.current) {
        throw new Error('ငွေဖြည့်သွင်းမှု တင်သွင်းနေဆဲ ဖြစ်ပါသည်။ ခဏစောင့်ပါ။');
      }

      const rawId =
        params.clientRequestId && /^[a-zA-Z0-9_-]{6,80}$/.test(params.clientRequestId)
          ? params.clientRequestId
          : `rec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const id = rawId;
      const currentUser = latestRef.current.user;

      rechargeSubmitInFlightRef.current = true;
      try {
        if (isSupabaseConfigured) {
          recentlyLocalRechargeIdsRef.current.add(id);
          window.setTimeout(() => recentlyLocalRechargeIdsRef.current.delete(id), 15000);

          const optimisticRecharge: RechargeRecord = {
            id,
            rechargeNo: 'RC-...',
            userId: currentUser?.userId,
            userName: currentUser?.name,
            userPhone: currentUser?.phone,
            userEmail: currentUser?.email,
            amountMmk: params.amountMmk,
            provider: params.provider,
            accountNumber: params.accountNumber,
            screenshotPreview: params.screenshotPreview,
            screenshotName: params.screenshotName,
            status: 'စစ်ဆေးဆဲ',
            createdAt: formatNow(),
            createdAtIso: new Date().toISOString(),
          };
          setRecharges((prev) =>
            prev.some((r) => r.id === id) ? prev : [optimisticRecharge, ...prev],
          );

          let created: RechargeRecord;
          try {
            created = await createCloudRecharge({
              id,
              user: currentUser,
              amountMmk: params.amountMmk,
              provider: params.provider,
              accountNumber: params.accountNumber,
              receiptFile: params.receiptFile,
              precompressedBlob: params.precompressedBlob,
              precompressedBlobPromise: params.precompressedBlobPromise,
              receiptName: params.screenshotName,
            });
          } catch (err) {
            recentlyLocalRechargeIdsRef.current.delete(id);
            setRecharges((prev) => prev.filter((r) => r.id !== id));
            setMessages((prev) =>
              prev.filter((m) => m.id !== `recharge-${id}`),
            );
            throw err;
          }

          setRecharges((prev) =>
            prev.some((r) => r.id === id || r.id === created.id)
              ? prev.map((r) => (r.id === id || r.id === created.id ? created : r))
              : [created, ...prev],
          );
          setMessages((prev) => upsertRechargeInboxMessage(prev, created));

          // Send Telegram notification in background without blocking UI completion
          void notifyTelegramRecharge({
            id: created.id,
            recharge_code: created.rechargeNo,
            user_id: created.userId ?? currentUser?.userId ?? null,
            user_name: created.userName ?? currentUser?.name ?? null,
            user_phone: created.userPhone ?? currentUser?.phone ?? null,
            user_email: created.userEmail ?? currentUser?.email ?? null,
            payment_method: created.provider,
            account_number: created.accountNumber,
            amount: created.amountMmk,
            receipt_url: created.screenshotPreview ?? null,
            receipt_name: created.screenshotName ?? params.screenshotName ?? null,
            status: created.status,
            created_at: new Date().toISOString(),
          })
            .then((res) => {
              params.onTelegramResult?.(res);
            })
            .catch((err) => {
              params.onTelegramResult?.({
                ok: false,
                error: err instanceof Error ? err.message : 'Telegram notification failed',
              });
            });

          return created;
        }

        const existingMatch = latestRef.current.recharges.find((r) => r.id === id);
        if (existingMatch) return existingMatch;

        const maxExistingNo = latestRef.current.recharges.reduce((max, r) => {
          const m = (r.rechargeNo || '').match(/^RC-(\d+)$/i);
          return m ? Math.max(max, Number(m[1]) || 0) : max;
        }, rechargeCounter);
        const nextCounter = maxExistingNo + 1;
        const rechargeNo = `RC-${String(nextCounter).padStart(4, '0')}`;
        const createdAt = formatNow();

        const createdAtIso = new Date().toISOString();
        const newRecharge: RechargeRecord = {
          id,
          rechargeNo,
          userId: currentUser?.userId,
          userName: currentUser?.name,
          userPhone: currentUser?.phone,
          userEmail: currentUser?.email,
          amountMmk: params.amountMmk,
          provider: params.provider,
          accountNumber: params.accountNumber,
          screenshotPreview: params.screenshotPreview,
          screenshotName: params.screenshotName,
          status: 'စစ်ဆေးဆဲ',
          createdAt,
          createdAtIso,
        };

        setRechargeCounter(nextCounter);
        setRecharges((prev) => [newRecharge, ...prev]);
        setMessages((prev) => upsertRechargeInboxMessage(prev, newRecharge));

        return newRecharge;
      } finally {
        rechargeSubmitInFlightRef.current = false;
      }
    },
    [rechargeCounter],
  );

  const approveRecharge = useCallback(async (rechargeId: string) => {
    const target =
      latestRef.current.adminRecharges.find((r) => r.id === rechargeId) ||
      latestRef.current.recharges.find((r) => r.id === rechargeId);
    if (!target || target.status !== 'စစ်ဆေးဆဲ') return;

    let reviewedAtIso = new Date().toISOString();
    let updatedRecord: RechargeRecord = {
      ...target,
      status: 'အတည်ပြုပြီး',
      reviewedAtIso,
    };

    if (isSupabaseConfigured) {
      if (!adminPinRef.current) {
        throw new Error('Admin PIN session expired. Please unlock Admin Panel again.');
      }
      const apiRes = await performAdminCloudAction({
        adminPin: adminPinRef.current,
        action: 'approve_recharge',
        id: rechargeId,
      });
      if (!apiRes.ok || !apiRes.recharge) {
        if (apiRes.serviceRoleConfigured === false) {
          setAdminServiceRoleConfigured(false);
          setAdminSyncError(apiRes.error || 'Missing SUPABASE_SERVICE_ROLE_KEY');
        }
        const errMsg = apiRes.error || 'Recharge cannot be approved';
        // If duplicate/already processed, sync authoritative DB balance immediately instead of silently ignoring
        if (apiRes.duplicate || apiRes.alreadyProcessed) {
          const activeUser = latestRef.current.user;
          if (
            activeUser &&
            belongsToUser(target, activeUser) &&
            typeof apiRes.newBalance === 'number' &&
            Number.isFinite(apiRes.newBalance)
          ) {
            setWalletBalance(Math.max(0, Math.round(apiRes.newBalance)));
          }
          if (activeUser) {
            void refreshCloudData(activeUser, { silent: true, force: true });
          }
        }
        captureAppError({
          source: 'admin',
          action: 'Approve Recharge',
          message: errMsg,
          endpoint: '/api/admin/action',
        });
        throw new Error(errMsg);
      }
      if (apiRes.recharge.reviewedAtIso) {
        reviewedAtIso = apiRes.recharge.reviewedAtIso;
      }
      updatedRecord = { ...apiRes.recharge, reviewedAtIso };

      const activeUser = latestRef.current.user;
      if (
        activeUser &&
        belongsToUser(updatedRecord, activeUser) &&
        typeof apiRes.newBalance === 'number' &&
        Number.isFinite(apiRes.newBalance)
      ) {
        // Strictly replace displayed balance with authoritative DB balance returned by server
        setWalletBalance(Math.max(0, Math.round(apiRes.newBalance)));
      }
    }

    setAdminRecharges((prev) =>
      prev.map((r) => (r.id === rechargeId ? updatedRecord : r)),
    );
    setRecharges((prev) =>
      prev.map((r) => (r.id === rechargeId ? updatedRecord : r)),
    );

    const currentUser = latestRef.current.user;
    const isCurrentCustomer = currentUser
      ? belongsToUser(updatedRecord, currentUser)
      : !updatedRecord.userId;

    if (isCurrentCustomer) {
      setMessages((msgs) => upsertRechargeInboxMessage(msgs, updatedRecord));
      if (isSupabaseConfigured && currentUser) {
        void refreshCloudData(currentUser, { silent: true, force: true });
      } else {
        setWalletBalance((bal) => bal + updatedRecord.amountMmk);
      }
    }
  }, [refreshCloudData]);

  const rejectRecharge = useCallback(async (rechargeId: string, reason?: string) => {
    const target =
      latestRef.current.adminRecharges.find((r) => r.id === rechargeId) ||
      latestRef.current.recharges.find((r) => r.id === rechargeId);
    if (!target || target.status !== 'စစ်ဆေးဆဲ') return;

    const trimmedReason = reason?.trim() || '';
    const defaultReason =
      'ငွေဖြည့်သွင်းမှု အချက်အလက် မကိုက်ညီပါသဖြင့် ပယ်ဖျက်ထားပါသည်။';
    const savedNote = trimmedReason || defaultReason;

    let updatedRecord: RechargeRecord = {
      ...target,
      status: 'ပယ်ဖျက်ပြီး',
      adminNote: savedNote,
    };

    if (isSupabaseConfigured) {
      if (!adminPinRef.current) {
        throw new Error('Admin PIN session expired. Please unlock Admin Panel again.');
      }
      const apiRes = await performAdminCloudAction({
        adminPin: adminPinRef.current,
        action: 'reject_recharge',
        id: rechargeId,
        reason: savedNote,
      });
      if (!apiRes.ok || !apiRes.recharge) {
        if (apiRes.serviceRoleConfigured === false) {
          setAdminServiceRoleConfigured(false);
          setAdminSyncError(apiRes.error || 'Missing SUPABASE_SERVICE_ROLE_KEY');
        }
        const errMsg = apiRes.error || 'Recharge cannot be rejected';
        captureAppError({
          source: 'admin',
          action: 'Reject Recharge',
          message: errMsg,
          endpoint: '/api/admin/action',
        });
        throw new Error(errMsg);
      }
      updatedRecord = apiRes.recharge;
    }

    setAdminRecharges((prev) =>
      prev.map((r) => (r.id === rechargeId ? updatedRecord : r)),
    );
    setRecharges((prev) =>
      prev.map((r) => (r.id === rechargeId ? updatedRecord : r)),
    );

    const currentUser = latestRef.current.user;
    const isCurrentCustomer = currentUser
      ? belongsToUser(updatedRecord, currentUser)
      : !updatedRecord.userId;

    if (isCurrentCustomer) {
      setMessages((msgs) => upsertRechargeInboxMessage(msgs, updatedRecord));
    }
  }, []);

  const updateShopSettings = useCallback(
    (patch: Partial<ShopSettings>) => {
      setShopSettings((prev) => {
        const nextPatch =
          patch.bgColor !== undefined
            ? { ...patch, bgColor: normalizeStoreThemeHex(patch.bgColor) }
            : patch;
        const next: ShopSettings = { ...prev, ...nextPatch };
        // Keep Spin Wheel enabled state aligned when edited from Games Hub panel
        if (nextPatch.gamesHubSettings?.games?.spinWheel !== undefined) {
          const hubSpinEnabled = nextPatch.gamesHubSettings.games.spinWheel.enabled !== false;
          const currentSpin = resolveSpinWheelSettings(prev.spinWheel);
          if (currentSpin.enabled !== hubSpinEnabled) {
            next.spinWheel = resolveSpinWheelSettings({
              ...currentSpin,
              enabled: hubSpinEnabled,
              guaranteedSegmentId: null,
            });
          }
        }
        pushSettingsSnapshotToCloud({ shopSettings: next });
        return next;
      });
    },
    [pushSettingsSnapshotToCloud],
  );

  const saveAvatarPresets = useCallback(async (presets: AvatarPreset[]): Promise<void> => {
    const cleanPresets = sanitizeAvatarPresets(presets);
    const nextShopSettings: ShopSettings = {
      ...latestRef.current.shopSettings,
      avatarPresets: cleanPresets,
    };
    latestRef.current.shopSettings = nextShopSettings;
    setShopSettings((prev) => ({
      ...prev,
      avatarPresets: cleanPresets,
    }));
    writeStorage(STORAGE_KEYS.shopSettings, nextShopSettings);

    if (isSupabaseConfigured) {
      await syncShopSettingsToCloud({
        shopSettings: nextShopSettings,
        games: latestRef.current.games,
        paymentAccounts: latestRef.current.paymentAccounts,
        promoSlides: latestRef.current.promoSlides,
      });
    }
  }, []);

  const refreshCustomerReferrals = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
    referralCode: string;
  }> => {
    const activeUser = latestRef.current.user;
    if (!activeUser) {
      setReferralCode('');
      setReferredBy(null);
      setCustomerReferrals([]);
      setReferralStats(emptyCustomerReferralStats());
      setReferralWalletHistory([]);
      setReferralError(null);
      return { ok: false, error: 'Please sign in first.', referralCode: '' };
    }

    const fallbackCode =
      normalizeReferralCode(activeUser.referralCode) ||
      generateReferralCode(activeUser.userId || activeUser.phone || activeUser.email);

    // Immediately show deterministic code so UI never stalls on YY-.... or Generating link...
    setReferralCode((prev) => normalizeReferralCode(prev) || fallbackCode);
    setIsLoadingReferrals(true);
    setReferralError(null);

    try {
      const res = await fetchCustomerReferralData();
      if (res.ok) {
        const resolvedCode = normalizeReferralCode(res.referralCode) || fallbackCode;
        setReferralCode(resolvedCode);
        setReferredBy(res.referredBy ?? null);
        setCustomerReferrals(res.referrals);
        setReferralStats(res.stats);
        setReferralWalletHistory(res.walletHistory);
        if (res.settings) {
          setShopSettings((prev) => ({
            ...prev,
            referralSettings: sanitizeReferralSettings(res.settings),
          }));
        }
        if (activeUser.referralCode !== resolvedCode) {
          const updatedUser = { ...activeUser, referralCode: resolvedCode };
          latestRef.current.user = updatedUser;
          setUser(updatedUser);
          writeStorage(STORAGE_KEYS.user, updatedUser);
        }
        if (!res.referralCode) {
          void saveCustomerReferralCodeToCloud({
            userId: activeUser.userId,
            referralCode: resolvedCode,
          });
        }
        setReferralError(null);
        return { ok: true, referralCode: resolvedCode };
      }

      // Server unavailable or missing code: persist deterministic fallback directly to profile DB
      setReferralCode(fallbackCode);
      if (activeUser.referralCode !== fallbackCode) {
        const updatedUser = { ...activeUser, referralCode: fallbackCode };
        latestRef.current.user = updatedUser;
        setUser(updatedUser);
        writeStorage(STORAGE_KEYS.user, updatedUser);
      }
      void saveCustomerReferralCodeToCloud({
        userId: activeUser.userId,
        referralCode: fallbackCode,
      });
      const errMsg = res.error || 'Could not sync referral history from server.';
      setReferralError(errMsg);
      return { ok: false, error: errMsg, referralCode: fallbackCode };
    } catch (err) {
      setReferralCode(fallbackCode);
      void saveCustomerReferralCodeToCloud({
        userId: activeUser.userId,
        referralCode: fallbackCode,
      });
      const errMsg = err instanceof Error ? err.message : 'Referral refresh failed';
      setReferralError(errMsg);
      return { ok: false, error: errMsg, referralCode: fallbackCode };
    } finally {
      setIsLoadingReferrals(false);
    }
  }, []);

  const applyReferralCodeForCurrentUser = useCallback(
    async (rawCode: string): Promise<{ ok: boolean; error?: string }> => {
      if (referralApplyInFlightRef.current) {
        return {
          ok: false,
          error: 'မိတ်ဆက်ကုတ်ကို အတည်ပြုနေဆဲ ဖြစ်ပါသည်။ ခဏစောင့်ပါ။',
        };
      }
      referralApplyInFlightRef.current = true;
      try {
        const res = await applyCustomerReferralCode(rawCode);
        if (res.ok) {
          if (res.referralCode) setReferralCode(res.referralCode);
          if (res.referredBy) setReferredBy(res.referredBy);
          void refreshCustomerReferrals();
        }
        return { ok: res.ok, error: res.error };
      } finally {
        referralApplyInFlightRef.current = false;
      }
    },
    [refreshCustomerReferrals],
  );

  const claimReferralBonuses = useCallback(
    async (
      referralId?: string,
    ): Promise<{
      ok: boolean;
      duplicate?: boolean;
      claimedCount?: number;
      claimedAmountMmk?: number;
      walletBalance?: number;
      error?: string;
    }> => {
      if (referralClaimInFlightRef.current) {
        return {
          ok: false,
          duplicate: true,
          error: 'Bonus ကို ထုတ်ယူနေဆဲ ဖြစ်ပါသည်။ ခဏစောင့်ပါ။',
        };
      }
      referralClaimInFlightRef.current = true;
      try {
        const res = await claimCustomerReferralBonuses(referralId);
        // Always update referral lists/stats and authoritative wallet balance if returned by server
        if (Array.isArray(res.referrals)) {
          setCustomerReferrals(res.referrals);
        }
        if (res.stats) {
          setReferralStats(res.stats);
        }
        if (Array.isArray(res.walletHistory)) {
          setReferralWalletHistory(res.walletHistory);
        }
        if (typeof res.walletBalance === 'number') {
          setWalletBalance(Math.max(0, Math.round(res.walletBalance)));
        }
        if (!res.ok) {
          return {
            ok: false,
            duplicate: res.duplicate,
            walletBalance: res.walletBalance,
            error: res.error || 'Bonus ထုတ်ယူ၍မရပါ။',
          };
        }
        setReferralError(null);
        return {
          ok: true,
          claimedCount: res.claimedCount || 0,
          claimedAmountMmk: res.claimedAmountMmk || 0,
          walletBalance: res.walletBalance,
        };
      } finally {
        referralClaimInFlightRef.current = false;
      }
    },
    [],
  );

  const saveReferralSettings = useCallback(
    async (next: ReferralSettings): Promise<{ ok: boolean; error?: string }> => {
      const clean = sanitizeReferralSettings(next);
      const nextShopSettings: ShopSettings = {
        ...latestRef.current.shopSettings,
        referralSettings: clean,
      };
      latestRef.current.shopSettings = nextShopSettings;
      setShopSettings((prev) => ({
        ...prev,
        referralSettings: clean,
      }));
      writeStorage(STORAGE_KEYS.shopSettings, nextShopSettings);

      const adminPin = adminPinRef.current;
      if (adminPin) {
        const serverRes = await performAdminCloudAction({
          adminPin,
          action: 'save_referral_settings',
          settings: clean,
        });
        if (!serverRes.ok) {
          return { ok: false, error: serverRes.error || 'Failed to save referral settings' };
        }
      } else if (isSupabaseConfigured) {
        await syncShopSettingsToCloud({
          shopSettings: nextShopSettings,
          games: latestRef.current.games,
          paymentAccounts: latestRef.current.paymentAccounts,
          promoSlides: latestRef.current.promoSlides,
        });
      }
      return { ok: true };
    },
    [],
  );

  const giftCodeRedeemInFlightRef = useRef(false);

  const redeemGiftCode = useCallback(
    async (
      code: string,
      requestId: string,
    ): Promise<{
      ok: boolean;
      code?: string;
      amountMmk?: number;
      walletBalance?: number;
      duplicate?: boolean;
      errorCode?: string;
      error?: string;
    }> => {
      if (giftCodeRedeemInFlightRef.current) {
        return {
          ok: false,
          duplicate: true,
          error: 'Gift code ကို စစ်ဆေးနေဆဲ ဖြစ်ပါသည်။ ခဏစောင့်ပါ။',
        };
      }
      giftCodeRedeemInFlightRef.current = true;
      try {
        const res = await redeemGiftCodeOnServer({ code, requestId });
        if (typeof res.walletBalance === 'number') {
          setWalletBalance(Math.max(0, Math.round(res.walletBalance)));
        }
        if (Array.isArray(res.walletHistory)) {
          setReferralWalletHistory(res.walletHistory);
        }
        if (!res.ok) {
          return {
            ok: false,
            errorCode: res.errorCode,
            walletBalance: res.walletBalance,
            error: res.error || 'Gift code ထုတ်ယူ၍မရပါ။',
          };
        }
        void refreshCloudData(latestRef.current.user, { silent: true, force: true });
        return {
          ok: true,
          code: res.code,
          amountMmk: res.amountMmk ?? 0,
          walletBalance: res.walletBalance,
          duplicate: res.duplicate,
        };
      } finally {
        giftCodeRedeemInFlightRef.current = false;
      }
    },
    [refreshCloudData],
  );

  const listAdminGiftCodes = useCallback(async (): Promise<{
    ok: boolean;
    giftCodes?: GiftCodeRecord[];
    schemaNeedsMigration?: boolean;
    error?: string;
  }> => {
    const adminPin = adminPinRef.current;
    if (!adminPin) {
      return { ok: false, error: 'Admin session is locked. Please unlock again.' };
    }
    return listGiftCodesAdminApi(adminPin);
  }, []);

  const fetchAdminSpinChancesOverview = useCallback(
    async (
      search = '',
    ): Promise<{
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
    }> => {
      const adminPin = adminPinRef.current;
      if (!adminPin) {
        return { ok: false, error: 'Admin session is locked. Please unlock again.' };
      }
      return fetchAdminSpinChancesOverviewApi(adminPin, search);
    },
    [],
  );

  const adjustAdminSpinChance = useCallback(
    async (params: {
      targetUserId: string;
      delta: number;
      reason?: string;
      requestId: string;
    }) => {
      const adminPin = adminPinRef.current;
      if (!adminPin) {
        return { ok: false, error: 'Admin session is locked. Please unlock again.' };
      }
      return adjustAdminSpinChanceApi(adminPin, params);
    },
    [],
  );

  const resetAdminUserSpinsToday = useCallback(async (targetUserId: string) => {
    const adminPin = adminPinRef.current;
    if (!adminPin) {
      return { ok: false, error: 'Admin session is locked. Please unlock again.' };
    }
    return resetAdminUserSpinsTodayApi(adminPin, targetUserId);
  }, []);

  const createAdminGiftCode = useCallback(
    async (
      input: GiftCodeFormInput,
    ): Promise<{
      ok: boolean;
      giftCode?: GiftCodeRecord;
      schemaNeedsMigration?: boolean;
      error?: string;
    }> => {
      const adminPin = adminPinRef.current;
      if (!adminPin) {
        return { ok: false, error: 'Admin session is locked. Please unlock again.' };
      }
      return createGiftCodeAdminApi(adminPin, input);
    },
    [],
  );

  const updateAdminGiftCode = useCallback(
    async (
      id: string,
      input: Partial<GiftCodeFormInput>,
    ): Promise<{ ok: boolean; giftCode?: GiftCodeRecord; error?: string }> => {
      const adminPin = adminPinRef.current;
      if (!adminPin) {
        return { ok: false, error: 'Admin session is locked. Please unlock again.' };
      }
      return updateGiftCodeAdminApi(adminPin, id, input);
    },
    [],
  );

  const toggleAdminGiftCode = useCallback(
    async (
      id: string,
      isActive: boolean,
    ): Promise<{ ok: boolean; giftCode?: GiftCodeRecord; error?: string }> => {
      const adminPin = adminPinRef.current;
      if (!adminPin) {
        return { ok: false, error: 'Admin session is locked. Please unlock again.' };
      }
      return toggleGiftCodeAdminApi(adminPin, id, isActive);
    },
    [],
  );

  const deleteAdminGiftCode = useCallback(
    async (id: string): Promise<{ ok: boolean; deletedId?: string; error?: string }> => {
      const adminPin = adminPinRef.current;
      if (!adminPin) {
        return { ok: false, error: 'Admin session is locked. Please unlock again.' };
      }
      return deleteGiftCodeAdminApi(adminPin, id);
    },
    [],
  );

  const fetchAdminGiftCodeRedemptions = useCallback(
    async (
      id: string,
    ): Promise<{ ok: boolean; redemptions?: GiftCodeRedemptionRecord[]; error?: string }> => {
      const adminPin = adminPinRef.current;
      if (!adminPin) {
        return { ok: false, error: 'Admin session is locked. Please unlock again.' };
      }
      return fetchGiftCodeRedemptionsAdminApi(adminPin, id);
    },
    [],
  );

  useEffect(() => {
    captureRefCodeFromUrl();
  }, []);

  useEffect(() => {
    if (user?.userId) {
      const immediateCode =
        normalizeReferralCode(user.referralCode) ||
        generateReferralCode(user.userId || user.phone || user.email);
      setReferralCode((prev) => normalizeReferralCode(prev) || immediateCode);
      void refreshCustomerReferrals();
    } else {
      setReferralCode('');
      setReferredBy(null);
      setCustomerReferrals([]);
      setReferralStats(emptyCustomerReferralStats());
      setReferralWalletHistory([]);
      setReferralError(null);
    }
  }, [user?.userId, refreshCustomerReferrals]);

  const verifyAdminPin = useCallback(
    async (candidatePin: string): Promise<boolean> => {
      const clean = candidatePin.trim();
      if (!clean) return false;
      const storedHash = latestRef.current.shopSettings.adminPinHash;
      if (storedHash) {
        return verifySecret(clean, storedHash);
      }
      return clean === DEFAULT_ADMIN_PIN;
    },
    [],
  );

  const updateAdminPin = useCallback(
    async (newPin: string): Promise<void> => {
      const cleanPin = newPin.trim();
      if (cleanPin.length < 4) return;
      const hashed = await hashSecret(cleanPin);
      const nextShopSettings: ShopSettings = {
        ...latestRef.current.shopSettings,
        adminPinHash: hashed,
      };
      latestRef.current.shopSettings = nextShopSettings;
      adminPinRef.current = cleanPin;
      setShopSettings((prev) => ({ ...prev, adminPinHash: hashed }));

      if (isSupabaseConfigured) {
        await syncShopSettingsToCloud({
          shopSettings: nextShopSettings,
          games: latestRef.current.games,
          paymentAccounts: latestRef.current.paymentAccounts,
          promoSlides: latestRef.current.promoSlides,
        });
      }
    },
    [],
  );

  const updateGame = useCallback(
    (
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
    ) => {
      setGames((prev) => {
        const next = prev.map((g) => (g.id === gameId ? { ...g, ...patch } : g));
        pushSettingsSnapshotToCloud({ games: next });
        return next;
      });
    },
    [pushSettingsSnapshotToCloud],
  );

  const addGameSlot = useCallback(
    (params?: {
      title?: string;
      subtitle?: string;
      currencyName?: string;
      image?: string;
      iconBadge?: string;
      asBlankSlot?: boolean;
      inputMode?: GameItem['inputMode'];
      lookupCode?: GameItem['lookupCode'];
      idLabel?: string;
      idPlaceholder?: string;
      serverIdLabel?: string;
      serverIdPlaceholder?: string;
    }) => {
      const isBlank = Boolean(params?.asBlankSlot);
      const id = `custom-game-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const title =
        params?.title?.trim() || (isBlank ? 'New Game Slot (Draft)' : 'New Game');
      const inputMode = params?.inputMode || 'id_server';
      const defaults = getDefaultLabelsForInputMode(inputMode);
      const hasServerId = inputMode === 'id_server' || inputMode === 'server_only';
      const newGame: GameItem = {
        id,
        title,
        shortTitle: title,
        subtitle: params?.subtitle?.trim() || (isBlank ? 'Placeholder Slot' : 'Top-Up'),
        currencyName: params?.currencyName?.trim() || 'Coins',
        image: params?.image || undefined,
        iconBadge: params?.iconBadge?.trim() || '🎮',
        accentColor: '#d97706',
        isPlaceholder: isBlank,
        enabled: !isBlank,
        inputMode,
        lookupCode: params?.lookupCode || 'none',
        idLabel: params?.idLabel?.trim() || defaults.idLabel,
        idPlaceholder: params?.idPlaceholder?.trim() || defaults.idPlaceholder,
        hasServerId,
        serverIdLabel: hasServerId
          ? params?.serverIdLabel?.trim() || defaults.serverIdLabel
          : undefined,
        serverIdPlaceholder: hasServerId
          ? params?.serverIdPlaceholder?.trim() || defaults.serverIdPlaceholder
          : undefined,
        packages: {
          Global: [],
          Myanmar: [],
        },
      };
      setGames((prev) => {
        const next = [...prev, newGame];
        pushSettingsSnapshotToCloud({ games: next });
        return next;
      });
      return newGame;
    },
    [pushSettingsSnapshotToCloud],
  );

  const updatePackage = useCallback(
    (
      gameId: string,
      server: ServerRegion,
      pkgId: string,
      patch: Partial<GamePackage>,
    ) => {
      setGames((prev) => {
        const next = prev.map((g) => {
          if (g.id !== gameId) return g;
          return {
            ...g,
            packages: {
              ...g.packages,
              [server]: (g.packages[server] || []).map((p) =>
                p.id === pkgId ? { ...p, ...patch } : p,
              ),
            },
          };
        });
        pushSettingsSnapshotToCloud({ games: next });
        return next;
      });
    },
    [pushSettingsSnapshotToCloud],
  );

  const addPackage = useCallback(
    (
      gameId: string,
      servers: ServerRegion[],
      pkgData: Omit<GamePackage, 'id'>,
    ) => {
      const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      setGames((prev) => {
        const next = prev.map((g) => {
          if (g.id !== gameId) return g;
          const nextPackages = { ...g.packages };
          servers.forEach((srv) => {
            const newPkg: GamePackage = {
              ...pkgData,
              id: `${gameId}-${srv.toLowerCase()}-${stamp}`,
            };
            nextPackages[srv] = [...(nextPackages[srv] || []), newPkg];
          });
          return {
            ...g,
            packages: nextPackages,
          };
        });
        pushSettingsSnapshotToCloud({ games: next });
        return next;
      });
    },
    [pushSettingsSnapshotToCloud],
  );

  const addBlankPackageSlots = useCallback(
    (gameId: string, server: ServerRegion, count = 1) => {
      setGames((prev) => {
        const next = prev.map((g) => {
          if (g.id !== gameId) return g;
          const existing = g.packages[server] || [];
          const baseIndex = existing.filter((p) => p.isPlaceholder).length + 1;
          const newSlots: GamePackage[] = Array.from({ length: count }, (_, idx) => ({
            id: `${gameId}-${server.toLowerCase()}-slot-${Date.now()}-${idx}`,
            name: `Extra Slot #${baseIndex + idx} (နေရာလွတ်)`,
            subLabel: 'Editable template slot',
            priceMmk: 0,
            category: 'packs',
            instantDelivery: true,
            popular: false,
            iconBadge: '✨',
            badgeText: 'Slot',
            customNote: '',
            isPlaceholder: true,
            enabled: false,
          }));

          return {
            ...g,
            packages: {
              ...g.packages,
              [server]: [...existing, ...newSlots],
            },
          };
        });
        pushSettingsSnapshotToCloud({ games: next });
        return next;
      });
    },
    [pushSettingsSnapshotToCloud],
  );

  const deletePackage = useCallback(
    (gameId: string, server: ServerRegion, pkgId: string) => {
      setGames((prev) => {
        const next = prev.map((g) => {
          if (g.id !== gameId) return g;
          return {
            ...g,
            packages: {
              ...g.packages,
              [server]: (g.packages[server] || []).filter((p) => p.id !== pkgId),
            },
          };
        });
        pushSettingsSnapshotToCloud({ games: next });
        return next;
      });
    },
    [pushSettingsSnapshotToCloud],
  );

  const updatePaymentAccount = useCallback(
    (id: string, patch: Partial<PaymentAccount>) => {
      setPaymentAccounts((prev) => {
        const next = prev.map((acc) => {
          if (acc.id !== id) return acc;
          const merged: PaymentAccount = { ...acc, ...patch };
          const hasLogoPatch = Object.prototype.hasOwnProperty.call(patch, 'logoUrl');
          const cleanLogo = sanitizeMediaUrl(
            hasLogoPatch ? patch.logoUrl : merged.logoUrl,
          );
          return {
            ...merged,
            logoUrl: cleanLogo,
          };
        });
        pushSettingsSnapshotToCloud({ paymentAccounts: next });
        return next;
      });
    },
    [pushSettingsSnapshotToCloud],
  );

  const addPaymentAccount = useCallback(
    (params: Omit<PaymentAccount, 'id'>): PaymentAccount => {
      const id = `pay-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const cleanLogo = sanitizeMediaUrl(params.logoUrl);
      const newAccount: PaymentAccount = {
        ...params,
        logoUrl: cleanLogo,
        id,
        enabled: params.enabled ?? true,
        isCustom: true,
      };
      setPaymentAccounts((prev) => {
        const next = [...prev, newAccount];
        pushSettingsSnapshotToCloud({ paymentAccounts: next });
        return next;
      });
      return newAccount;
    },
    [pushSettingsSnapshotToCloud],
  );

  const deletePaymentAccount = useCallback(
    (id: string) => {
      setPaymentAccounts((prev) => {
        const next = prev.filter((acc) => acc.id !== id);
        pushSettingsSnapshotToCloud({ paymentAccounts: next });
        return next;
      });
    },
    [pushSettingsSnapshotToCloud],
  );

  const restoreDefaultPaymentAccounts = useCallback(() => {
    setPaymentAccounts(PAYMENT_ACCOUNTS);
    pushSettingsSnapshotToCloud({ paymentAccounts: PAYMENT_ACCOUNTS });
  }, [pushSettingsSnapshotToCloud]);

  const addPromoSlide = useCallback(
    (params: Omit<PromoSlide, 'id'>): PromoSlide => {
      const id = `slide-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const newSlide: PromoSlide = {
        ...params,
        id,
      };
      setPromoSlides((prev) => {
        const next = [...prev, newSlide];
        pushSettingsSnapshotToCloud({ promoSlides: next });
        return next;
      });
      return newSlide;
    },
    [pushSettingsSnapshotToCloud],
  );

  const updatePromoSlide = useCallback(
    (id: string, patch: Partial<PromoSlide>) => {
      setPromoSlides((prev) => {
        const next = prev.map((slide) => (slide.id === id ? { ...slide, ...patch } : slide));
        pushSettingsSnapshotToCloud({ promoSlides: next });
        return next;
      });
    },
    [pushSettingsSnapshotToCloud],
  );

  const deletePromoSlide = useCallback(
    (id: string) => {
      setPromoSlides((prev) => {
        const next = prev.filter((slide) => slide.id !== id);
        pushSettingsSnapshotToCloud({ promoSlides: next });
        return next;
      });
    },
    [pushSettingsSnapshotToCloud],
  );

  const resetPromoSlides = useCallback(() => {
    setPromoSlides(PROMO_SLIDES);
    pushSettingsSnapshotToCloud({ promoSlides: PROMO_SLIDES });
  }, [pushSettingsSnapshotToCloud]);

  const addVipLevel = useCallback(
    (params: Omit<VipTier, 'id'>): VipTier => {
      const id = `vip-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const created: VipTier = {
        ...params,
        id,
        enabled: params.enabled ?? true,
      };
      setShopSettings((prev) => {
        const currentList = resolveVipTiers(prev.vipLevels);
        const nextList = [...currentList, created].sort(
          (a, b) => a.requiredAmountMmk - b.requiredAmountMmk,
        );
        const next = { ...prev, vipLevels: nextList };
        pushSettingsSnapshotToCloud({ shopSettings: next });
        return next;
      });
      return created;
    },
    [pushSettingsSnapshotToCloud],
  );

  const updateVipLevel = useCallback(
    (id: string, patch: Partial<VipTier>) => {
      setShopSettings((prev) => {
        const currentList = resolveVipTiers(prev.vipLevels);
        const nextList = currentList
          .map((tier) => (tier.id === id ? { ...tier, ...patch } : tier))
          .sort((a, b) => a.requiredAmountMmk - b.requiredAmountMmk);
        const next = { ...prev, vipLevels: nextList };
        pushSettingsSnapshotToCloud({ shopSettings: next });
        return next;
      });
    },
    [pushSettingsSnapshotToCloud],
  );

  const deleteVipLevel = useCallback(
    (id: string) => {
      setShopSettings((prev) => {
        const currentList = resolveVipTiers(prev.vipLevels);
        const nextList = currentList.filter((tier) => tier.id !== id);
        const next = { ...prev, vipLevels: nextList };
        pushSettingsSnapshotToCloud({ shopSettings: next });
        return next;
      });
    },
    [pushSettingsSnapshotToCloud],
  );

  const resetVipLevels = useCallback(() => {
    setShopSettings((prev) => {
      const next = { ...prev, vipLevels: DEFAULT_VIP_TIERS };
      pushSettingsSnapshotToCloud({ shopSettings: next });
      return next;
    });
  }, [pushSettingsSnapshotToCloud]);

  const claimVipBonus = useCallback(
    async (
      tierId: string,
    ): Promise<{ ok: boolean; bonusAmountMmk: number; error?: string }> => {
      const currentUser = latestRef.current.user;
      if (!currentUser) {
        return {
          ok: false,
          bonusAmountMmk: 0,
          error: 'VIP Bonus ရယူရန် အကောင့်အရင် ဝင်ရောက်ပေးပါ။',
        };
      }
      if (latestRef.current.banStatus?.isActive) {
        return {
          ok: false,
          bonusAmountMmk: 0,
          error: formatAccountBannedMessage(latestRef.current.banStatus.reason),
        };
      }

      const tier = vipLevels.find(
        (t) => t.id === tierId && t.enabled !== false,
      );
      if (!tier) {
        return {
          ok: false,
          bonusAmountMmk: 0,
          error: 'သက်ဆိုင်ရာ VIP Level ကို ရှာမတွေ့ပါ သို့မဟုတ် ပိတ်ထားပါသည်။',
        };
      }

      const bonusAmount = Math.max(0, Math.round(Number(tier.bonusAmountMmk) || 0));
      if (bonusAmount <= 0) {
        return {
          ok: false,
          bonusAmountMmk: 0,
          error: 'ဒီ VIP Level အတွက် Bonus သတ်မှတ်ထားခြင်း မရှိပါ။',
        };
      }

      if (vipSummary.totalSpentMmk < tier.requiredAmountMmk) {
        return {
          ok: false,
          bonusAmountMmk: 0,
          error: `ပြီးစီးသည့် Order စုစုပေါင်း ${tier.requiredAmountMmk.toLocaleString('en-US')} MMK ပြည့်မီမှ Claim ယူနိုင်ပါမည်။`,
        };
      }

      const alreadyClaimed = vipClaims.some(
        (c) => c.tierId === tier.id && belongsToUser(c, currentUser),
      );
      if (alreadyClaimed) {
        return {
          ok: false,
          bonusAmountMmk: 0,
          error: `${tier.name} Bonus ကို ရယူပြီးသား ဖြစ်ပါသည်။`,
        };
      }

      if (isSupabaseConfigured) {
        try {
          const result = await claimCloudVipBonus({ user: currentUser, tier });
          setVipClaims((prev) => {
            if (prev.some((c) => c.id === result.claim.id)) return prev;
            return [result.claim, ...prev];
          });
          setAdminVipClaims((prev) => {
            if (prev.length === 0 && !adminPinRef.current) return prev;
            if (prev.some((c) => c.id === result.claim.id)) return prev;
            return [result.claim, ...prev];
          });
          if (typeof result.walletBalance === 'number' && Number.isFinite(result.walletBalance)) {
            setWalletBalance(Math.max(0, Math.round(result.walletBalance)));
          } else {
            void refreshCloudData(currentUser, { silent: true, force: true });
          }
          setMessages((msgs) => [
            {
              id: `msg-vip-claim-${Date.now()}`,
              title: `🎁 ${tier.name} VIP Bonus ရယူပြီးပါပြီ`,
              body: `သင့် Wallet ထဲသို့ VIP Bonus ${result.bonusAmountMmk.toLocaleString('en-US')} MMK ထည့်သွင်းပေးပြီးပါပြီ။`,
              createdAt: formatNow(),
              read: false,
              kind: 'system',
              userId: currentUser.userId,
            },
            ...msgs,
          ]);
          return { ok: true, bonusAmountMmk: result.bonusAmountMmk };
        } catch (err) {
          return {
            ok: false,
            bonusAmountMmk: 0,
            error:
              err instanceof Error
                ? err.message
                : 'VIP Bonus Claim လုပ်ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
          };
        }
      }

      const newClaim: VipClaimRecord = {
        id: `${currentUser.userId}::${tier.id}`,
        userId: currentUser.userId,
        userName: currentUser.name,
        userPhone: currentUser.phone,
        userEmail: currentUser.email,
        tierId: tier.id,
        tierName: tier.name,
        bonusAmountMmk: bonusAmount,
        claimedAt: formatNow(),
      };

      setVipClaims((prev) => [newClaim, ...prev]);
      setAdminVipClaims((prev) => [newClaim, ...prev]);
      setWalletBalance((bal) => bal + bonusAmount);
      setMessages((msgs) => [
        {
          id: `msg-vip-claim-${Date.now()}`,
          title: `🎁 ${tier.name} VIP Bonus ရယူပြီးပါပြီ`,
          body: `သင့် Wallet ထဲသို့ VIP Bonus ${bonusAmount.toLocaleString('en-US')} MMK ထည့်သွင်းပေးပြီးပါပြီ။`,
          createdAt: formatNow(),
          read: false,
          kind: 'system',
          userId: currentUser.userId,
        },
        ...msgs,
      ]);

      return { ok: true, bonusAmountMmk: bonusAmount };
    },
    [vipLevels, vipSummary.totalSpentMmk, vipClaims],
  );

  const resetVipClaim = useCallback(async (claimId: string) => {
    if (isSupabaseConfigured) {
      if (!adminPinRef.current) {
        throw new Error('Admin PIN session expired. Please unlock Admin Panel again.');
      }
      const res = await performAdminCloudAction({
        adminPin: adminPinRef.current,
        action: 'reset_vip_claim',
        id: claimId,
      });
      if (!res.ok) {
        if (res.serviceRoleConfigured === false) {
          setAdminServiceRoleConfigured(false);
          setAdminSyncError(res.error || 'Missing SUPABASE_SERVICE_ROLE_KEY');
        }
        throw new Error(res.error || 'Failed to reset VIP claim');
      }
    }
    setVipClaims((prev) => prev.filter((item) => item.id !== claimId));
    setAdminVipClaims((prev) => prev.filter((item) => item.id !== claimId));
  }, []);

  const resetAllVipClaims = useCallback(async () => {
    if (isSupabaseConfigured) {
      if (!adminPinRef.current) {
        throw new Error('Admin PIN session expired. Please unlock Admin Panel again.');
      }
      const res = await performAdminCloudAction({
        adminPin: adminPinRef.current,
        action: 'reset_all_vip_claims',
      });
      if (!res.ok) {
        if (res.serviceRoleConfigured === false) {
          setAdminServiceRoleConfigured(false);
          setAdminSyncError(res.error || 'Missing SUPABASE_SERVICE_ROLE_KEY');
        }
        throw new Error(res.error || 'Failed to reset VIP claims');
      }
    }
    setVipClaims([]);
    setAdminVipClaims([]);
  }, []);

  // Automatic Daily Reset at 12:00 AM Myanmar Time (UTC+6:30)
  useEffect(() => {
    const checkDayRollover = () => {
      const nextDay = getMyanmarDateKey();
      setCurrentMyanmarDayKey((prev) => {
        if (prev !== nextDay) {
          setSpinUsageState({ dateKey: nextDay, counts: {} });
          return nextDay;
        }
        return prev;
      });
    };
    const timer = window.setInterval(checkDayRollover, 30000);
    window.addEventListener('focus', checkDayRollover);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', checkDayRollover);
    };
  }, []);

  const spinWheelSettings = useMemo(
    () => resolveSpinWheelSettings(shopSettings.spinWheel),
    [shopSettings.spinWheel],
  );

  const spinsUsedToday = useMemo(() => {
    if (serverLuckySpinStatus && serverLuckySpinStatus.todayKey === currentMyanmarDayKey) {
      return Math.max(0, Math.floor(Number(serverLuckySpinStatus.spinsUsedToday) || 0));
    }
    const uid = user?.userId || 'guest';
    if (spinUsageState.dateKey !== currentMyanmarDayKey) return 0;
    const entry = spinUsageState.counts?.[uid];
    if (!entry) return 0;
    if (
      spinWheelSettings.limitsResetAt &&
      (!entry.lastAt || entry.lastAt <= spinWheelSettings.limitsResetAt)
    ) {
      return 0;
    }
    return Math.max(0, Math.floor(Number(entry.count) || 0));
  }, [currentMyanmarDayKey, serverLuckySpinStatus, spinUsageState, spinWheelSettings.limitsResetAt, user?.userId]);

  const todayApprovedDepositMmk = useMemo(() => {
    const localSum = computeTodayApprovedDepositMmk({
      recharges,
      todayKey: currentMyanmarDayKey,
      matchesUser: (rec) => {
        if (user) return belongsToUser(rec, user);
        return !isSupabaseConfigured && !rec.userId;
      },
    });
    if (serverLuckySpinStatus && serverLuckySpinStatus.todayKey === currentMyanmarDayKey) {
      return Math.max(localSum, Number(serverLuckySpinStatus.todayApprovedDepositMmk) || 0);
    }
    return localSum;
  }, [currentMyanmarDayKey, recharges, serverLuckySpinStatus, user]);

  const adminBonusSpinsToday = useMemo(() => {
    if (serverLuckySpinStatus && serverLuckySpinStatus.todayKey === currentMyanmarDayKey) {
      return Math.max(0, Math.floor(Number(serverLuckySpinStatus.adminBonusSpinsToday) || 0));
    }
    return 0;
  }, [currentMyanmarDayKey, serverLuckySpinStatus]);

  const spinEligibility = useMemo(
    () =>
      computeSpinEligibility({
        settings: spinWheelSettings,
        todayApprovedDepositMmk,
        spinsUsedToday,
        adminBonusSpinsToday,
      }),
    [spinWheelSettings, todayApprovedDepositMmk, spinsUsedToday, adminBonusSpinsToday],
  );

  const updateSpinWheelSettings = useCallback(
    (patch: Partial<SpinWheelSettings>) => {
      setShopSettings((prev) => {
        const current = resolveSpinWheelSettings(prev.spinWheel);
        const merged = resolveSpinWheelSettings({
          ...current,
          ...patch,
          guaranteedSegmentId: null,
        });
        const currentGames = sanitizeGamesHubSettings(prev.gamesHubSettings);
        const nextGames =
          patch.enabled !== undefined
            ? {
                ...currentGames,
                games: {
                  ...currentGames.games,
                  spinWheel: {
                    ...currentGames.games.spinWheel,
                    enabled: merged.enabled,
                  },
                },
              }
            : currentGames;
        const next = { ...prev, spinWheel: merged, gamesHubSettings: nextGames };
        pushSettingsSnapshotToCloud({ shopSettings: next });
        return next;
      });
    },
    [pushSettingsSnapshotToCloud],
  );

  const resetSpinDailyLimits = useCallback(() => {
    const nowIso = new Date().toISOString();
    const todayKey = getMyanmarDateKey();
    setSpinUsageState({
      dateKey: todayKey,
      counts: {},
    });
    setServerLuckySpinStatus((prev) =>
      prev
        ? {
            ...prev,
            spinsUsedToday: 0,
            remainingSpinsToday:
              prev.earnedSpinsToday !== null ? prev.earnedSpinsToday : null,
            canSpin: true,
            blockReason: null,
          }
        : prev,
    );
    updateSpinWheelSettings({ limitsResetAt: nowIso });
    const adminPin = adminPinRef.current;
    if (adminPin && isSupabaseConfigured) {
      void resetAdminAllSpinsTodayApi(adminPin).catch(() => {});
    }
  }, [updateSpinWheelSettings]);

  const playSpinWheel = useCallback(async (): Promise<{
    ok: boolean;
    segment?: SpinWheelSegment;
    bonusAmountMmk: number;
    walletBalance?: number;
    error?: string;
  }> => {
    const currentUser = latestRef.current.user;
    const currentSpin = resolveSpinWheelSettings(
      latestRef.current.shopSettings.spinWheel,
    );

    if (!currentSpin.enabled) {
      return {
        ok: false,
        bonusAmountMmk: 0,
        error: 'Spin Wheel ကို ယာယီပိတ်ထားပါသည်။',
      };
    }

    if (latestRef.current.banStatus?.isActive) {
      return {
        ok: false,
        bonusAmountMmk: 0,
        error: formatAccountBannedMessage(latestRef.current.banStatus.reason),
      };
    }

    if (isSupabaseConfigured && !currentUser) {
      return {
        ok: false,
        bonusAmountMmk: 0,
        error: 'Spin Bonus ရယူရန် အကောင့်အရင် ဝင်ရောက်ပေးပါ။',
      };
    }

    if (isSupabaseConfigured && currentUser) {
      const res = await playCloudSpinWheel({ user: currentUser });
      if (!res.ok || !res.segment) {
        return {
          ok: false,
          bonusAmountMmk: 0,
          error: res.error || 'Spin Wheel လှည့်ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
        };
      }

      // Hold realtime wallet/usage overwrites while the 4.25s wheel spin animation finishes
      spinAnimatingUntilRef.current = Date.now() + 5000;

      const todayKey = getMyanmarDateKey();
      const nowIso = new Date().toISOString();
      const bonus = Math.max(0, Math.round(Number(res.bonusAmountMmk) || 0));
      setSpinUsageState((prev) => ({
        dateKey: todayKey,
        counts: {
          ...(prev.dateKey === todayKey ? prev.counts : {}),
          [currentUser.userId]: {
            count:
              typeof res.spinsUsedToday === 'number'
                ? res.spinsUsedToday
                : (prev.dateKey === todayKey
                    ? prev.counts[currentUser.userId]?.count || 0
                    : 0) + 1,
            lastAt: nowIso,
          },
        },
      }));

      return {
        ok: true,
        segment: res.segment,
        bonusAmountMmk: bonus,
        walletBalance:
          typeof res.walletBalance === 'number' ? res.walletBalance : undefined,
      };
    }

    if (!spinEligibility.canSpin) {
      return {
        ok: false,
        bonusAmountMmk: 0,
        error:
          spinEligibility.blockReason ||
          'ယနေ့အတွက် လှည့်ခွင့်မရှိတော့ပါ / သတ်မှတ်ငွေပမာဏ ထပ်မံဖြည့်သွင်းပါ။',
      };
    }

    const uid = currentUser?.userId || 'guest';
    const { segment } = selectSpinWheelWinner(currentSpin);
    const bonusAmountMmk = Math.max(
      0,
      Math.round(Number(segment.bonusAmountMmk) || 0),
    );
    const todayKey = getMyanmarDateKey();
    const nowIso = new Date().toISOString();
    setSpinUsageState((prev) => ({
      dateKey: todayKey,
      counts: {
        ...(prev.dateKey === todayKey ? prev.counts : {}),
        [uid]: {
          count: spinsUsedToday + 1,
          lastAt: nowIso,
        },
      },
    }));

    return {
      ok: true,
      segment,
      bonusAmountMmk,
      walletBalance: walletBalance + bonusAmountMmk,
    };
  }, [spinEligibility, spinsUsedToday, walletBalance]);

  const commitSpinWheelRewardToWallet = useCallback(
    (params: {
      segment: SpinWheelSegment;
      bonusAmountMmk: number;
      nextWalletBalance?: number;
    }) => {
      spinAnimatingUntilRef.current = 0;
      const bonus = Math.max(0, Math.round(Number(params.bonusAmountMmk) || 0));
      if (typeof params.nextWalletBalance === 'number' && Number.isFinite(params.nextWalletBalance)) {
        setWalletBalance(Math.max(0, Math.round(params.nextWalletBalance)));
      } else if (isSupabaseConfigured) {
        const activeUser = latestRef.current.user;
        if (activeUser) {
          void refreshCloudData(activeUser, { silent: true, force: true });
        }
      } else if (bonus > 0) {
        setWalletBalance((bal) => bal + bonus);
      }

      if (bonus > 0) {
        const activeUserId = latestRef.current.user?.userId;
        setMessages((msgs) => [
          {
            id: `msg-spin-${Date.now()}`,
            title: `🎡 Spin Wheel Bonus (${params.segment.label}) ရရှိပါပြီ`,
            body: `ကံစမ်းမဲဘီးမှ ${bonus.toLocaleString('en-US')} MMK ကို သင့် Wallet ထဲသို့ အလိုအလျောက် ထည့်သွင်းပေးပြီးပါပြီ။`,
            createdAt: formatNow(),
            read: false,
            kind: 'system',
            userId: activeUserId,
          },
          ...msgs,
        ]);
      }
    },
    [refreshCloudData],
  );

  const refreshGamesStatus = useCallback(async () => {
    if (!isSupabaseConfigured || !latestRef.current.user) {
      setTicketBalance(0);
      setSpinChanceBalance(0);
      setServerLuckySpinStatus(null);
      setGameSessions([]);
      setHubSpinHistory([]);
      return;
    }
    setIsLoadingGames(true);
    try {
      const res = await fetchGamesStatusFromServer();
      if (res.ok) {
        if (typeof res.walletBalance === 'number') {
          setWalletBalance(res.walletBalance);
        }
        if (typeof res.ticketBalance === 'number') {
          setTicketBalance(res.ticketBalance);
        }
        if (typeof res.spinChanceBalance === 'number') {
          setSpinChanceBalance(res.spinChanceBalance);
        }
        if (res.luckySpin) {
          setServerLuckySpinStatus(res.luckySpin);
        }
        if (res.spinWheelSettings) {
          setShopSettings((prev) => ({
            ...prev,
            spinWheel: resolveSpinWheelSettings(res.spinWheelSettings),
          }));
        }
        if (Array.isArray(res.recentSessions)) {
          setGameSessions(res.recentSessions);
        }
        if (Array.isArray(res.recentSpins)) {
          setHubSpinHistory(res.recentSpins);
        }
        if (Array.isArray(res.spinSegments) && res.spinSegments.length > 0) {
          setHubSpinSegments(res.spinSegments);
        }
        setGamesSchemaNeedsMigration(Boolean(res.schemaNeedsMigration));
      }
    } finally {
      setIsLoadingGames(false);
    }
  }, []);

  const playHubSpinWheel = useCallback(async (requestIdArg?: string) => {
    if (!isSupabaseConfigured) {
      return { ok: false, error: 'Spin Wheel requires server connection.' };
    }
    const requestId =
      requestIdArg && /^[A-Za-z0-9_-]{8,96}$/.test(requestIdArg)
        ? requestIdArg
        : `lspin_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const res = await playHubSpinWheelOnServer({ requestId });
    if (typeof res.walletBalance === 'number' && Number.isFinite(res.walletBalance)) {
      setWalletBalance(Math.max(0, Math.round(res.walletBalance)));
    }
    if (typeof res.ticketBalance === 'number' && Number.isFinite(res.ticketBalance)) {
      setTicketBalance(Math.max(0, Math.floor(res.ticketBalance)));
    }
    if (typeof res.remainingSpinsToday === 'number' || typeof res.spinsUsedToday === 'number') {
      const todayKey = getMyanmarDateKey();
      const nowIso = new Date().toISOString();
      const uid = latestRef.current.user?.userId || 'guest';
      setServerLuckySpinStatus((prev) => ({
        todayKey,
        todayApprovedDepositMmk:
          typeof res.todayApprovedDepositMmk === 'number'
            ? res.todayApprovedDepositMmk
            : prev?.todayApprovedDepositMmk ?? 0,
        spinsUsedToday:
          typeof res.spinsUsedToday === 'number'
            ? res.spinsUsedToday
            : prev?.spinsUsedToday ?? 0,
        adminBonusSpinsToday:
          typeof res.adminBonusSpinsToday === 'number'
            ? res.adminBonusSpinsToday
            : prev?.adminBonusSpinsToday ?? 0,
        rechargeEarnedSpinsToday:
          typeof res.earnedSpinsToday === 'number' && typeof res.adminBonusSpinsToday === 'number'
            ? Math.max(0, res.earnedSpinsToday - res.adminBonusSpinsToday)
            : prev?.rechargeEarnedSpinsToday ?? 0,
        earnedSpinsToday:
          res.earnedSpinsToday !== undefined ? res.earnedSpinsToday : prev?.earnedSpinsToday ?? 0,
        remainingSpinsToday:
          res.remainingSpinsToday !== undefined
            ? res.remainingSpinsToday
            : prev?.remainingSpinsToday ?? 0,
        maxSpinsPerDay:
          typeof res.maxSpinsPerDay === 'number' ? res.maxSpinsPerDay : prev?.maxSpinsPerDay ?? 5,
        canSpin:
          res.remainingSpinsToday === null
            ? true
            : typeof res.remainingSpinsToday === 'number'
              ? res.remainingSpinsToday > 0
              : prev?.canSpin ?? false,
        blockReason: res.ok ? null : res.error || null,
      }));
      if (typeof res.spinsUsedToday === 'number') {
        setSpinUsageState((prev) => ({
          dateKey: todayKey,
          counts: {
            ...(prev.dateKey === todayKey ? prev.counts : {}),
            [uid]: { count: res.spinsUsedToday!, lastAt: nowIso },
          },
        }));
      }
      if (typeof res.remainingSpinsToday === 'number') {
        setSpinChanceBalance(Math.max(0, Math.floor(res.remainingSpinsToday)));
      }
    }
    if (res.ok && res.spin) {
      const spinRec = res.spin;
      setHubSpinHistory((prev) => [spinRec, ...prev.filter((s) => s.id !== spinRec.id)].slice(0, 30));
    }
    return res;
  }, []);

  const purchaseGameTickets = useCallback(
    async (packId: TicketPackId) => {
      if (!isSupabaseConfigured) {
        return { ok: false, error: 'Ticket purchases require server connection.' };
      }
      const requestId = `tkt_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      const res = await purchaseGameTicketsOnServer({ packId, requestId });
      if (typeof res.walletBalance === 'number' && Number.isFinite(res.walletBalance)) {
        setWalletBalance(Math.max(0, Math.round(res.walletBalance)));
      }
      if (typeof res.ticketBalance === 'number' && Number.isFinite(res.ticketBalance)) {
        setTicketBalance(Math.max(0, Math.floor(res.ticketBalance)));
      }
      if (res.schemaNeedsMigration !== undefined) {
        setGamesSchemaNeedsMigration(Boolean(res.schemaNeedsMigration));
      }
      return res;
    },
    [],
  );

  const startGameSession = useCallback(async (gameId: MiniGameId) => {
    if (!isSupabaseConfigured) {
      return { ok: false, error: 'Games require server connection.' };
    }
    const requestId = `gs_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const res = await startGameSessionOnServer({ gameId, requestId });
    if (typeof res.walletBalance === 'number' && Number.isFinite(res.walletBalance)) {
      setWalletBalance(Math.max(0, Math.round(res.walletBalance)));
    }
    if (typeof res.ticketBalance === 'number' && Number.isFinite(res.ticketBalance)) {
      setTicketBalance(Math.max(0, Math.floor(res.ticketBalance)));
    }
    return res;
  }, []);

  const completeGameSession = useCallback(
    async (sessionId: string, score: number) => {
      if (!isSupabaseConfigured) {
        return { ok: false, error: 'Games require server connection.' };
      }
      const res = await completeGameSessionOnServer({ sessionId, score });
      if (typeof res.walletBalance === 'number' && Number.isFinite(res.walletBalance)) {
        setWalletBalance(Math.max(0, Math.round(res.walletBalance)));
      }
      if (typeof res.ticketBalance === 'number' && Number.isFinite(res.ticketBalance)) {
        setTicketBalance(Math.max(0, Math.floor(res.ticketBalance)));
      }
      if (!res.ok) {
        return { ok: false, error: res.error || 'Could not claim reward.' };
      }
      const resultObj = {
        sessionId: res.sessionId || sessionId,
        gameId: (res.gameId || 'diamondRainCatch') as MiniGameId,
        score: res.score ?? Math.max(0, Math.round(score)),
        tier: (res.tier || 'none') as GameRewardTier,
        rewardMmk: Math.min(MAX_GAME_REWARD_MMK, Math.max(0, res.rewardMmk ?? 0)),
        walletBalance: res.walletBalance ?? walletBalance,
        ticketBalance: res.ticketBalance ?? ticketBalance,
        duplicate: res.duplicate,
      };
      setGameSessions((prev) => [
        {
          id: resultObj.sessionId,
          gameId: resultObj.gameId,
          status: 'completed' as const,
          score: resultObj.score,
          rewardTier: resultObj.tier,
          rewardMmk: resultObj.rewardMmk,
          startedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
        },
        ...prev.filter((s) => s.id !== resultObj.sessionId),
      ].slice(0, 20));
      return { ok: true, result: resultObj };
    },
    [ticketBalance, walletBalance],
  );

  const banCustomerAccount = useCallback(
    async (params: {
      userId?: string;
      email?: string;
      phone?: string;
      userName?: string;
      reason?: string;
    }): Promise<{ ok: boolean; record?: BannedUserRecord; error?: string }> => {
      const cleanUserId = params.userId?.trim() || undefined;
      const cleanEmail = params.email?.trim().toLowerCase() || undefined;
      const cleanPhone = params.phone?.trim()
        ? normalizePhone(params.phone.trim())
        : undefined;
      const cleanUserName = params.userName?.trim() || undefined;
      const cleanReason = params.reason?.trim() || DEFAULT_BAN_REASON;

      if (!cleanUserId && !cleanEmail && !cleanPhone) {
        return {
          ok: false,
          error: 'Email, Phone, သို့မဟုတ် User ID အနည်းဆုံး တစ်ခု ထည့်သွင်းပေးပါ။',
        };
      }

      if (isSupabaseConfigured) {
        if (!adminPinRef.current) {
          return { ok: false, error: 'Admin PIN session expired.' };
        }
        const res = await performAdminCloudAction({
          adminPin: adminPinRef.current,
          action: 'ban_user',
          userId: cleanUserId,
          email: cleanEmail,
          phone: cleanPhone,
          userName: cleanUserName,
          reason: cleanReason,
        });
        if (!res.ok || !res.bannedUser) {
          if (res.serviceRoleConfigured === false) {
            setAdminServiceRoleConfigured(false);
            setAdminSyncError(res.error || 'Missing SUPABASE_SERVICE_ROLE_KEY');
          }
          return { ok: false, error: res.error || 'Account ban failed' };
        }
        const record = res.bannedUser;
        setAdminBannedUsers((prev) => [
          record,
          ...prev.filter((item) => item.id !== record.id),
        ]);
        if (latestRef.current.user && matchesBannedRecord(record, latestRef.current.user)) {
          setBanStatus(record);
        }
        return { ok: true, record };
      }

      const now = formatNow();
      const existing = adminBannedUsers.find(
        (b) =>
          b.isActive &&
          ((cleanUserId && b.userId === cleanUserId) ||
            (cleanPhone && b.phone === cleanPhone) ||
            (cleanEmail && b.email?.toLowerCase() === cleanEmail)),
      );
      const record: BannedUserRecord = existing
        ? {
            ...existing,
            userId: cleanUserId || existing.userId,
            email: cleanEmail || existing.email,
            phone: cleanPhone || existing.phone,
            userName: cleanUserName || existing.userName,
            reason: cleanReason,
            updatedAt: now,
          }
        : {
            id: `ban-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            userId: cleanUserId,
            email: cleanEmail,
            phone: cleanPhone,
            userName: cleanUserName,
            reason: cleanReason,
            bannedBy: 'admin_panel',
            isActive: true,
            createdAt: now,
          };

      setAdminBannedUsers((prev) => {
        const next = [record, ...prev.filter((item) => item.id !== record.id)];
        writeStorage(STORAGE_KEYS.bannedUsers, next);
        return next;
      });
      if (latestRef.current.user && matchesBannedRecord(record, latestRef.current.user)) {
        setBanStatus(record);
      }
      return { ok: true, record };
    },
    [adminBannedUsers],
  );

  const unbanCustomerAccount = useCallback(
    async (banId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!banId) return { ok: false, error: 'Missing ban ID' };
      if (isSupabaseConfigured) {
        if (!adminPinRef.current) {
          return { ok: false, error: 'Admin PIN session expired.' };
        }
        const res = await performAdminCloudAction({
          adminPin: adminPinRef.current,
          action: 'unban_user',
          id: banId,
        });
        if (!res.ok) {
          if (res.serviceRoleConfigured === false) {
            setAdminServiceRoleConfigured(false);
            setAdminSyncError(res.error || 'Missing SUPABASE_SERVICE_ROLE_KEY');
          }
          return { ok: false, error: res.error || 'Failed to unban account' };
        }
        setAdminBannedUsers((prev) => prev.filter((item) => item.id !== banId));
      } else {
        setAdminBannedUsers((prev) => {
          const next = prev.filter((item) => item.id !== banId);
          writeStorage(STORAGE_KEYS.bannedUsers, next);
          return next;
        });
      }
      setBanStatus((curr) => (curr?.id === banId ? null : curr));
      return { ok: true };
    },
    [],
  );

  const sendCustomerWarning = useCallback(
    async (params: {
      userId?: string;
      email?: string;
      phone?: string;
      userName?: string;
      warningLevel: UserWarningLevel;
      reason?: string;
      customMessage?: string;
    }): Promise<{ ok: boolean; record?: UserWarningRecord; error?: string }> => {
      const cleanUserId = params.userId?.trim() || undefined;
      const cleanEmail = params.email?.trim().toLowerCase() || undefined;
      const cleanPhone = params.phone?.trim()
        ? normalizePhone(params.phone.trim())
        : undefined;
      const cleanUserName = params.userName?.trim() || undefined;
      const warningLevel = normalizeWarningLevel(params.warningLevel);
      const cleanReason = params.reason?.trim() || DEFAULT_WARNING_REASON;
      const cleanCustomMessage = params.customMessage?.trim() || undefined;

      if (!cleanUserId && !cleanEmail && !cleanPhone) {
        return {
          ok: false,
          error: 'Email, Phone, သို့မဟုတ် User ID အနည်းဆုံး တစ်ခု ထည့်သွင်းပေးပါ။',
        };
      }

      let record: UserWarningRecord;
      if (isSupabaseConfigured) {
        if (!adminPinRef.current) {
          return { ok: false, error: 'Admin PIN session expired.' };
        }
        const res = await performAdminCloudAction({
          adminPin: adminPinRef.current,
          action: 'send_warning',
          userId: cleanUserId,
          email: cleanEmail,
          phone: cleanPhone,
          userName: cleanUserName,
          warningLevel,
          reason: cleanReason,
          customMessage: cleanCustomMessage,
        });
        if (!res.ok || !res.userWarning) {
          if (res.serviceRoleConfigured === false) {
            setAdminServiceRoleConfigured(false);
            setAdminSyncError(res.error || 'Missing SUPABASE_SERVICE_ROLE_KEY');
          }
          return { ok: false, error: res.error || 'Failed to send warning' };
        }
        record = res.userWarning;
        setAdminUserWarnings((prev) => [
          record,
          ...prev.filter((item) => item.id !== record.id),
        ]);
      } else {
        const nowIso = new Date().toISOString();
        record = {
          id: `warn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          userId: cleanUserId,
          email: cleanEmail,
          phone: cleanPhone,
          userName: cleanUserName,
          warningLevel,
          reason: cleanReason,
          customMessage: cleanCustomMessage,
          sentBy: 'admin_panel',
          isActive: true,
          createdAt: formatNow(),
          createdAtIso: nowIso,
        };
        setAdminUserWarnings((prev) => {
          const next = [record, ...prev.filter((item) => item.id !== record.id)];
          writeStorage(STORAGE_KEYS.userWarnings, next);
          return next;
        });
      }

      const currentUser = latestRef.current.user;
      if (currentUser && matchesWarningRecord(record, currentUser)) {
        setUserWarnings((prev) => [
          record,
          ...prev.filter((item) => item.id !== record.id),
        ]);
        setMessages((prev) =>
          syncInboxMessagesWithRecords({
            existingMessages: prev,
            orders: latestRef.current.orders,
            recharges: latestRef.current.recharges,
            warnings: [record, ...effectiveUserWarnings.filter((w) => w.id !== record.id)],
            user: currentUser,
          }),
        );
      }
      return { ok: true, record };
    },
    [effectiveUserWarnings],
  );

  const clearCustomerWarning = useCallback(
    async (warningId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!warningId) return { ok: false, error: 'Missing warning ID' };
      if (isSupabaseConfigured) {
        if (!adminPinRef.current) {
          return { ok: false, error: 'Admin PIN session expired.' };
        }
        const res = await performAdminCloudAction({
          adminPin: adminPinRef.current,
          action: 'clear_warning',
          id: warningId,
        });
        if (!res.ok) {
          if (res.serviceRoleConfigured === false) {
            setAdminServiceRoleConfigured(false);
            setAdminSyncError(res.error || 'Missing SUPABASE_SERVICE_ROLE_KEY');
          }
          return { ok: false, error: res.error || 'Failed to clear warning' };
        }
        setAdminUserWarnings((prev) => prev.filter((item) => item.id !== warningId));
      } else {
        setAdminUserWarnings((prev) => {
          const next = prev.filter((item) => item.id !== warningId);
          writeStorage(STORAGE_KEYS.userWarnings, next);
          return next;
        });
      }

      const nextActiveForUser = effectiveUserWarnings.filter((w) => w.id !== warningId);
      setUserWarnings((prev) => prev.filter((item) => item.id !== warningId));
      if (latestRef.current.user) {
        setMessages((prev) =>
          syncInboxMessagesWithRecords({
            existingMessages: prev,
            orders: latestRef.current.orders,
            recharges: latestRef.current.recharges,
            warnings: nextActiveForUser,
            user: latestRef.current.user,
          }),
        );
      }
      return { ok: true };
    },
    [effectiveUserWarnings],
  );

  const escalateWarningToBan = useCallback(
    async (
      warning: UserWarningRecord,
      customBanReason?: string,
    ): Promise<{ ok: boolean; record?: BannedUserRecord; error?: string }> => {
      const reason =
        customBanReason?.trim() ||
        warning.customMessage?.trim() ||
        warning.reason?.trim() ||
        DEFAULT_BAN_REASON;
      return banCustomerAccount({
        userId: warning.userId,
        email: warning.email,
        phone: warning.phone,
        userName: warning.userName,
        reason,
      });
    },
    [banCustomerAccount],
  );

  const deductCustomerWallet = useCallback(
    async (params: {
      userId?: string;
      email?: string;
      phone?: string;
      userName?: string;
      amount: number;
    }): Promise<{
      ok: boolean;
      previousBalance?: number;
      newBalance?: number;
      actualDeducted?: number;
      customerWallet?: CustomerWalletRecord;
      error?: string;
    }> => {
      const cleanUserId = params.userId?.trim() || undefined;
      const cleanEmail = params.email?.trim().toLowerCase() || undefined;
      const cleanPhone = params.phone?.trim()
        ? normalizePhone(params.phone.trim())
        : undefined;
      const cleanUserName = params.userName?.trim() || undefined;
      const amount = Math.round(Number(params.amount));

      if (!Number.isFinite(amount) || amount <= 0) {
        return {
          ok: false,
          error: 'နှုတ်ယူမည့် MMK ပမာဏကို 0 ထက်ကြီးသော ဂဏန်းဖြင့် ထည့်သွင်းပါ။',
        };
      }

      if (!cleanUserId && !cleanEmail && !cleanPhone) {
        return {
          ok: false,
          error: 'Email, Phone, သို့မဟုတ် User ID အနည်းဆုံး တစ်ခု ထည့်သွင်းပေးပါ။',
        };
      }

      if (isSupabaseConfigured) {
        if (!adminPinRef.current) {
          return { ok: false, error: 'Admin PIN session expired.' };
        }
        const res = await performAdminCloudAction({
          adminPin: adminPinRef.current,
          action: 'deduct_wallet',
          userId: cleanUserId,
          email: cleanEmail,
          phone: cleanPhone,
          userName: cleanUserName,
          amount,
        });
        if (!res.ok) {
          if (res.serviceRoleConfigured === false) {
            setAdminServiceRoleConfigured(false);
            setAdminSyncError(res.error || 'Missing SUPABASE_SERVICE_ROLE_KEY');
          }
          const errMsg = res.error || 'Wallet balance deduction failed';
          captureAppError({
            source: 'admin',
            action: 'Deduct Customer Wallet Balance',
            message: errMsg,
            endpoint: '/api/admin/action',
          });
          return { ok: false, error: errMsg };
        }

        const updatedWallet = res.customerWallet;
        if (updatedWallet) {
          setAdminCustomerWallets((prev) => {
            const exists = prev.some((w) => w.userId === updatedWallet.userId);
            if (!exists) return [updatedWallet, ...prev];
            return prev.map((w) => (w.userId === updatedWallet.userId ? updatedWallet : w));
          });
        }

        // Silent update on customer side: update numeric balance only (ZERO inbox/warning/toast)
        const currentUser = latestRef.current.user;
        if (currentUser && typeof res.newBalance === 'number') {
          const activePhone = normalizePhone(currentUser.phone || '');
          const activeEmail = (currentUser.email || '').trim().toLowerCase();
          const matchedActive =
            (updatedWallet &&
              (updatedWallet.userId === currentUser.userId ||
                (updatedWallet.userPhone &&
                  normalizePhone(updatedWallet.userPhone) === activePhone) ||
                (updatedWallet.userEmail &&
                  updatedWallet.userEmail.trim().toLowerCase() === activeEmail))) ||
            (cleanUserId && cleanUserId === currentUser.userId) ||
            (cleanPhone && cleanPhone === activePhone) ||
            (cleanEmail && cleanEmail === activeEmail);
          if (matchedActive) {
            setWalletBalance(Math.max(0, Math.round(res.newBalance)));
          }
        }

        return {
          ok: true,
          previousBalance: res.previousBalance,
          newBalance: res.newBalance,
          actualDeducted: res.actualDeducted,
          customerWallet: updatedWallet,
        };
      }

      // Offline fallback: clamp safely to 0 and update silently without notifications
      const currentUser = latestRef.current.user;
      const activePhone = normalizePhone(currentUser?.phone || '');
      const activeEmail = (currentUser?.email || '').trim().toLowerCase();
      const matchesLocalUser =
        currentUser &&
        ((cleanUserId && cleanUserId === currentUser.userId) ||
          (cleanPhone && cleanPhone === activePhone) ||
          (cleanEmail && cleanEmail === activeEmail));

      if (!matchesLocalUser) {
        return { ok: false, error: 'Matching local customer wallet not found.' };
      }
      if (walletBalance <= 0) {
        return {
          ok: false,
          error: 'Customer Wallet လက်ကျန်ငွေ 0 MMK ဖြစ်နေပါသဖြင့် ထပ်မံနှုတ်ယူ၍မရပါ။',
        };
      }
      const prevBal = Math.max(0, Math.round(walletBalance));
      const nextBal = Math.max(0, prevBal - amount);
      const actualDeducted = prevBal - nextBal;
      setWalletBalance(nextBal);
      const localRecord: CustomerWalletRecord = {
        userId: currentUser.userId,
        userName: currentUser.name,
        userPhone: currentUser.phone,
        userEmail: currentUser.email,
        walletBalance: nextBal,
        lastLoginAt: currentUser.lastLoginAt,
      };
      setAdminCustomerWallets([localRecord]);
      return {
        ok: true,
        previousBalance: prevBal,
        newBalance: nextBal,
        actualDeducted,
        customerWallet: localRecord,
      };
    },
    [walletBalance],
  );

  const addCustomerWallet = useCallback(
    async (params: {
      userId?: string;
      email?: string;
      phone?: string;
      userName?: string;
      amount: number;
      note?: string;
      adjustmentId?: string;
    }): Promise<{
      ok: boolean;
      duplicate?: boolean;
      adjustmentId?: string;
      previousBalance?: number;
      newBalance?: number;
      actualAdded?: number;
      customerWallet?: CustomerWalletRecord;
      recharge?: RechargeRecord;
      error?: string;
    }> => {
      const cleanUserId = params.userId?.trim() || undefined;
      const cleanEmail = params.email?.trim().toLowerCase() || undefined;
      const cleanPhone = params.phone?.trim()
        ? normalizePhone(params.phone.trim())
        : undefined;
      const cleanUserName = params.userName?.trim() || undefined;
      const cleanNote = params.note?.trim() || undefined;
      const amount = Math.round(Number(params.amount));
      const adjustmentId =
        params.adjustmentId && /^[a-zA-Z0-9_-]{6,80}$/.test(params.adjustmentId)
          ? params.adjustmentId
          : `adj-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      // Scope idempotency lock strictly per adjustmentId — never lock the whole wallet or other adjustments globally
      if (addWalletInFlightIdsRef.current.has(adjustmentId)) {
        return {
          ok: false,
          adjustmentId,
          error: `Duplicate blocked: Adjustment (${adjustmentId}) ကို လုပ်ဆောင်နေဆဲ ဖြစ်ပါသည်။`,
        };
      }

      if (!Number.isFinite(amount) || amount <= 0) {
        return {
          ok: false,
          error: 'ပေါင်းထည့်မည့် MMK ပမာဏကို 0 ထက်ကြီးသော ဂဏန်းဖြင့် ထည့်သွင်းပါ။',
        };
      }

      if (!cleanUserId && !cleanEmail && !cleanPhone) {
        return {
          ok: false,
          error: 'Email, Phone, သို့မဟုတ် User ID အနည်းဆုံး တစ်ခု ထည့်သွင်းပေးပါ။',
        };
      }

      addWalletInFlightIdsRef.current.add(adjustmentId);
      try {
        if (isSupabaseConfigured) {
          if (!adminPinRef.current) {
            return { ok: false, error: 'Admin PIN session expired.' };
          }
          const res = await performAdminCloudAction({
            adminPin: adminPinRef.current,
            action: 'add_wallet',
            userId: cleanUserId,
            email: cleanEmail,
            phone: cleanPhone,
            userName: cleanUserName,
            amount,
            reason: cleanNote,
            adjustmentId,
          });
          if (!res.ok) {
            if (res.serviceRoleConfigured === false) {
              setAdminServiceRoleConfigured(false);
              setAdminSyncError(res.error || 'Missing SUPABASE_SERVICE_ROLE_KEY');
            }
            const errMsg = res.error || 'Wallet balance addition failed';
            captureAppError({
              source: 'admin',
              action: 'Add Customer Wallet Balance',
              message: errMsg,
              endpoint: '/api/admin/action',
            });
            return { ok: false, adjustmentId, error: errMsg };
          }

          const updatedWallet = res.customerWallet;
          if (updatedWallet) {
            setAdminCustomerWallets((prev) => {
              const exists = prev.some((w) => w.userId === updatedWallet.userId);
              if (!exists) return [updatedWallet, ...prev];
              return prev.map((w) => (w.userId === updatedWallet.userId ? updatedWallet : w));
            });
          }

          const addedRecharge = res.recharge;
          if (addedRecharge) {
            setAdminRecharges((prev) => [
              addedRecharge,
              ...prev.filter(
                (r) =>
                  r.id !== addedRecharge.id &&
                  (!addedRecharge.rechargeNo || r.rechargeNo !== addedRecharge.rechargeNo),
              ),
            ]);
          }

          const currentUser = latestRef.current.user;
          if (currentUser) {
            const activePhone = normalizePhone(currentUser.phone || '');
            const activeEmail = (currentUser.email || '').trim().toLowerCase();
            const matchedActive =
              (updatedWallet &&
                (updatedWallet.userId === currentUser.userId ||
                  (updatedWallet.userPhone &&
                    normalizePhone(updatedWallet.userPhone) === activePhone) ||
                  (updatedWallet.userEmail &&
                    updatedWallet.userEmail.trim().toLowerCase() === activeEmail))) ||
              (cleanUserId && cleanUserId === currentUser.userId) ||
              (cleanPhone && cleanPhone === activePhone) ||
              (cleanEmail && cleanEmail === activeEmail);

            if (matchedActive) {
              if (typeof res.newBalance === 'number' && Number.isFinite(res.newBalance)) {
                // Strictly replace with DB balance — never add delta locally
                setWalletBalance(Math.max(0, Math.round(res.newBalance)));
              }
              if (addedRecharge) {
                setRecharges((prev) => [
                  addedRecharge,
                  ...prev.filter(
                    (r) =>
                      r.id !== addedRecharge.id &&
                      (!addedRecharge.rechargeNo || r.rechargeNo !== addedRecharge.rechargeNo),
                  ),
                ]);
              }
            }
          }

          return {
            ok: true,
            duplicate: Boolean(res.duplicate),
            adjustmentId: res.adjustmentId || adjustmentId,
            previousBalance: res.previousBalance,
            newBalance: res.newBalance,
            actualAdded: res.actualAdded,
            customerWallet: updatedWallet,
            recharge: addedRecharge,
          };
        }

        // Offline fallback with strict adjustmentId idempotency
        const currentUser = latestRef.current.user;
        const activePhone = normalizePhone(currentUser?.phone || '');
        const activeEmail = (currentUser?.email || '').trim().toLowerCase();
        const matchesLocalUser =
          currentUser &&
          ((cleanUserId && cleanUserId === currentUser.userId) ||
            (cleanPhone && cleanPhone === activePhone) ||
            (cleanEmail && cleanEmail === activeEmail));

        if (!matchesLocalUser) {
          return { ok: false, error: 'Matching local customer wallet not found.' };
        }

        const prevBal = Math.max(0, Math.round(walletBalance));
        if (completedLocalAdjustmentIdsRef.current.has(adjustmentId)) {
          return {
            ok: true,
            duplicate: true,
            adjustmentId,
            previousBalance: prevBal,
            newBalance: prevBal,
            actualAdded: 0,
          };
        }
        completedLocalAdjustmentIdsRef.current.add(adjustmentId);

        const nextBal = prevBal + amount;
        const nowDisplay = formatNow();
        const nextCounter = rechargeCounter + 1;
        setRechargeCounter(nextCounter);
        const localRecharge: RechargeRecord = {
          id: `rec-adm-${adjustmentId}`,
          rechargeNo: `ADM-${String(nextCounter).padStart(4, '0')}`,
          userId: currentUser.userId,
          userName: currentUser.name,
          userPhone: currentUser.phone,
          userEmail: currentUser.email,
          amountMmk: amount,
          provider: 'Admin Added',
          accountNumber: 'Admin Added',
          screenshotName: 'Admin Added',
          status: 'အတည်ပြုပြီး',
          credited: true,
          adminNote: cleanNote
            ? `Admin Added · ${cleanNote}`
            : 'Admin Added (Admin မှ Wallet ထဲသို့ တိုက်ရိုက် ငွေပေါင်းထည့်ပေးထားပါသည်)',
          createdAt: nowDisplay,
        };
        setWalletBalance(nextBal);
        setRecharges((prev) => [localRecharge, ...prev.filter((r) => r.id !== localRecharge.id)]);
        setAdminRecharges((prev) => [localRecharge, ...prev.filter((r) => r.id !== localRecharge.id)]);
        const localRecord: CustomerWalletRecord = {
          userId: currentUser.userId,
          userName: currentUser.name,
          userPhone: currentUser.phone,
          userEmail: currentUser.email,
          walletBalance: nextBal,
          lastLoginAt: currentUser.lastLoginAt,
        };
        setAdminCustomerWallets([localRecord]);
        return {
          ok: true,
          duplicate: false,
          adjustmentId,
          previousBalance: prevBal,
          newBalance: nextBal,
          actualAdded: amount,
          customerWallet: localRecord,
          recharge: localRecharge,
        };
      } finally {
        addWalletInFlightIdsRef.current.delete(adjustmentId);
      }
    },
    [walletBalance, rechargeCounter],
  );

  const deleteCustomerAccount = useCallback(
    async (params: {
      userId?: string;
      email?: string;
      phone?: string;
      confirmText: string;
    }): Promise<{
      ok: boolean;
      deletedAccount?: DeletedAccountSummary | null;
      error?: string;
    }> => {
      const cleanUserId = params.userId?.trim() || undefined;
      const cleanEmail = params.email?.trim().toLowerCase() || undefined;
      const cleanPhone = params.phone?.trim()
        ? normalizePhone(params.phone.trim())
        : undefined;
      const cleanConfirm = (params.confirmText || '').trim();

      if (!cleanUserId && !cleanEmail && !cleanPhone) {
        return {
          ok: false,
          error: 'Please provide the target customer Email, Phone, or User ID.',
        };
      }

      if (cleanConfirm !== 'DELETE') {
        return {
          ok: false,
          error: 'Type DELETE exactly to confirm permanent account deletion.',
        };
      }

      const activeUser = latestRef.current.user;
      if (
        activeUser &&
        ((cleanUserId && activeUser.userId === cleanUserId) ||
          (cleanPhone && normalizePhone(activeUser.phone || '') === cleanPhone) ||
          (cleanEmail && (activeUser.email || '').trim().toLowerCase() === cleanEmail))
      ) {
        return {
          ok: false,
          error: 'You cannot delete your own currently signed-in account.',
        };
      }

      if (!isSupabaseConfigured) {
        return {
          ok: false,
          error: 'Cloud backend is not configured; cannot permanently delete account.',
        };
      }

      if (!adminPinRef.current) {
        return { ok: false, error: 'Admin PIN session expired.' };
      }

      const res = await performAdminCloudAction({
        adminPin: adminPinRef.current,
        action: 'delete_user_account',
        userId: cleanUserId,
        email: cleanEmail,
        phone: cleanPhone,
        confirmText: cleanConfirm,
        actorUserId: activeUser?.userId || undefined,
        actorEmail: activeUser?.email?.trim().toLowerCase() || undefined,
        actorPhone: activeUser?.phone ? normalizePhone(activeUser.phone) : undefined,
      });

      if (!res.ok) {
        if (res.serviceRoleConfigured === false) {
          setAdminServiceRoleConfigured(false);
          setAdminSyncError(res.error || 'Missing SUPABASE_SERVICE_ROLE_KEY');
        }
        const errMsg = res.error || 'Customer account deletion failed';
        captureAppError({
          source: 'admin',
          action: 'Delete Customer Account',
          message: errMsg,
          endpoint: '/api/admin/action',
        });
        return { ok: false, error: errMsg };
      }

      const deleted = res.deletedAccount;
      const matchPhones = new Set(
        [cleanPhone, deleted?.phone ? normalizePhone(deleted.phone) : ''].filter(Boolean) as string[],
      );
      const matchEmails = new Set(
        [cleanEmail, deleted?.email ? deleted.email.trim().toLowerCase() : ''].filter(
          Boolean,
        ) as string[],
      );
      const matchIds = new Set(
        [cleanUserId, deleted?.userId].filter(Boolean) as string[],
      );
      for (const p of matchPhones) {
        matchIds.add(deriveUserIdFromPhone(p));
        matchIds.add(`usr-${p}`);
      }

      const matchesDeleted = (item: {
        userId?: string | null;
        userPhone?: string | null;
        phone?: string | null;
        userEmail?: string | null;
        email?: string | null;
        referrerId?: string | null;
        referredUserId?: string | null;
        referredUserPhone?: string | null;
      }) => {
        if (item.userId && matchIds.has(item.userId)) return true;
        if (item.referrerId && matchIds.has(item.referrerId)) return true;
        if (item.referredUserId && matchIds.has(item.referredUserId)) return true;
        const p = normalizePhone(item.userPhone || item.phone || item.referredUserPhone || '');
        if (p && matchPhones.has(p)) return true;
        const e = (item.userEmail || item.email || '').trim().toLowerCase();
        if (e && matchEmails.has(e)) return true;
        return false;
      };

      setAdminCustomerWallets((prev) => prev.filter((w) => !matchesDeleted(w)));
      setAdminBannedUsers((prev) => prev.filter((b) => !matchesDeleted(b)));
      setAdminUserWarnings((prev) => prev.filter((w) => !matchesDeleted(w)));
      setAdminOrders((prev) => prev.filter((o) => !matchesDeleted(o)));
      setAdminRecharges((prev) => prev.filter((r) => !matchesDeleted(r)));
      setAdminVipClaims((prev) => prev.filter((c) => !matchesDeleted(c)));
      setAdminReferrals((prev) => prev.filter((r) => !matchesDeleted(r)));
      setAdminTopReferrers((prev) =>
        prev.filter((tr) => !matchIds.has(tr.referrerId)),
      );
      setOrders((prev) => prev.filter((o) => !matchesDeleted(o)));
      setRecharges((prev) => prev.filter((r) => !matchesDeleted(r)));
      setVipClaims((prev) => prev.filter((c) => !matchesDeleted(c)));
      setGameSessions((prev) =>
        prev.filter((s) => !(s as { userId?: string }).userId || !matchIds.has((s as { userId?: string }).userId || '')),
      );
      setHubSpinHistory((prev) => prev.filter((s) => !matchesDeleted(s)));

      for (const p of matchPhones) {
        removeLocalDirectoryEntry({ phone: p });
      }
      for (const e of matchEmails) {
        removeLocalDirectoryEntry({ email: e });
      }

      if (
        activeUser &&
        matchesDeleted({
          userId: activeUser.userId,
          phone: activeUser.phone,
          email: activeUser.email,
        })
      ) {
        try {
          window.localStorage.removeItem(STORAGE_KEYS.orders);
          window.localStorage.removeItem(STORAGE_KEYS.recharges);
          window.localStorage.removeItem(STORAGE_KEYS.vipClaims);
          window.localStorage.removeItem(STORAGE_KEYS.wallet);
          window.localStorage.removeItem(STORAGE_KEYS.messages);
          window.localStorage.removeItem(STORAGE_KEYS.savedIds);
          window.localStorage.removeItem(STORAGE_KEYS.spinUsage);
        } catch {
          // Ignore storage removal errors
        }
        logoutUser();
      }

      return {
        ok: true,
        deletedAccount: deleted ?? null,
      };
    },
    [logoutUser],
  );

  const checkTelegramWebhookStatus = useCallback(
    async (
      origin?: string,
    ): Promise<{ ok: boolean; status?: TelegramWebhookStatus; error?: string }> => {
      if (!isSupabaseConfigured) {
        return { ok: false, error: 'Supabase cloud backend not configured.' };
      }
      if (!adminPinRef.current) {
        return { ok: false, error: 'Admin PIN session expired.' };
      }
      const res = await performAdminCloudAction({
        adminPin: adminPinRef.current,
        action: 'get_telegram_status',
        origin: origin || (typeof window !== 'undefined' ? window.location.origin : undefined),
      });
      if (!res.ok) {
        const errMsg = res.error || 'Failed to check Telegram status';
        captureAppError({
          source: 'admin',
          action: 'Check Telegram Webhook Status',
          message: errMsg,
          endpoint: '/api/admin/action',
        });
        return { ok: false, error: errMsg };
      }
      return { ok: true, status: res.telegramStatus };
    },
    [],
  );

  const syncTelegramWebhook = useCallback(
    async (
      origin?: string,
    ): Promise<{ ok: boolean; status?: TelegramWebhookStatus; error?: string }> => {
      if (!isSupabaseConfigured) {
        return { ok: false, error: 'Supabase cloud backend not configured.' };
      }
      if (!adminPinRef.current) {
        return { ok: false, error: 'Admin PIN session expired.' };
      }
      const res = await performAdminCloudAction({
        adminPin: adminPinRef.current,
        action: 'sync_telegram_webhook',
        origin: origin || (typeof window !== 'undefined' ? window.location.origin : undefined),
      });
      if (!res.ok) {
        const errMsg = res.error || 'Failed to sync Telegram webhook';
        captureAppError({
          source: 'admin',
          action: 'Sync Telegram Webhook',
          message: errMsg,
          endpoint: '/api/admin/action',
        });
        return { ok: false, error: errMsg };
      }
      return { ok: true, status: res.telegramStatus };
    },
    [],
  );

  const markMessageRead = useCallback((messageId: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, read: true } : m)),
    );
  }, []);

  const markAllMessagesRead = useCallback(() => {
    setMessages((prev) => prev.map((m) => ({ ...m, read: true })));
  }, []);

  const isolatedOrders = useMemo(() => {
    if (!user) return isSupabaseConfigured ? [] : orders.filter((o) => !o.userId);
    return orders.filter((o) => belongsToUser(o, user));
  }, [orders, user]);

  const isolatedRecharges = useMemo(() => {
    if (!user) return isSupabaseConfigured ? [] : recharges.filter((r) => !r.userId);
    return recharges.filter((r) => belongsToUser(r, user));
  }, [recharges, user]);

  const isolatedVipClaims = useMemo(() => {
    if (!user) return [];
    return vipClaims.filter((c) => belongsToUser(c, user));
  }, [vipClaims, user]);

  const isolatedMessages = useMemo(() => {
    const ownOrderIds = new Set(isolatedOrders.map((o) => o.id));
    const ownRechargeIds = new Set(isolatedRecharges.map((r) => r.id));
    const ownWarningIds = new Set(effectiveUserWarnings.map((w) => w.id));

    return (Array.isArray(messages) ? messages : []).filter((m) => {
      if (!m) return false;
      if (!user) {
        if (m.kind === 'system') {
          return m.id.startsWith('msg-welcome');
        }
        return !isSupabaseConfigured && !m.userId;
      }
      if (m.kind === 'system') {
        return m.id.startsWith('msg-welcome') || m.userId === user.userId;
      }
      if (m.kind === 'order') {
        if (m.entityId && ownOrderIds.has(m.entityId)) return true;
        return Boolean(m.userId && m.userId === user.userId);
      }
      if (m.kind === 'recharge') {
        if (m.entityId && ownRechargeIds.has(m.entityId)) return true;
        return Boolean(m.userId && m.userId === user.userId);
      }
      if (m.kind === 'warning') {
        if (m.entityId && ownWarningIds.has(m.entityId)) return true;
        return Boolean(m.userId && m.userId === user.userId);
      }
      return Boolean(m.userId && m.userId === user.userId);
    });
  }, [effectiveUserWarnings, isolatedOrders, isolatedRecharges, messages, user]);

  const unreadCount = isolatedMessages.filter((m) => !m.read).length;

  const changePassword = useCallback(
    async (params: {
      currentPassword: string;
      newPassword: string;
    }): Promise<void> => {
      const activeUser = latestRef.current.user;
      if (!activeUser) {
        throw new Error('စကားဝှက်ပြောင်းလဲရန် အကောင့်ဝင်ထားရန် လိုအပ်ပါသည်။');
      }
      await changeAccountPassword({
        email: activeUser.email,
        phone: activeUser.phone,
        currentPassword: params.currentPassword,
        newPassword: params.newPassword,
      });
    },
    [],
  );

  const updateCustomerAvatar = useCallback(
    async (params: {
      avatarId?: string | null;
      avatarUrl?: string | null;
    }): Promise<void> => {
      const activeUser = latestRef.current.user;
      if (!activeUser) {
        throw new Error('Avatar ပြောင်းလဲရန် အကောင့်ဝင်ထားရန် လိုအပ်ပါသည်။');
      }
      const saved = await saveCustomerAvatarToCloud({
        avatarId: params.avatarId,
        avatarUrl: params.avatarUrl,
      });
      lastAvatarLocalWriteRef.current = Date.now();
      setUser((prev) => {
        if (!prev || prev.userId !== activeUser.userId) return prev;
        const next: UserAccount = { ...prev };
        if (saved.avatarId) {
          next.avatarId = saved.avatarId;
        } else {
          delete next.avatarId;
        }
        if (saved.avatarUrl) {
          next.avatarUrl = saved.avatarUrl;
        } else {
          delete next.avatarUrl;
        }
        latestRef.current.user = next;
        return next;
      });
    },
    [],
  );

  return {
    user,
    banStatus: effectiveBanStatus,
    userWarnings: effectiveUserWarnings,
    walletBalance,
    savedIds,
    orders: isolatedOrders,
    recharges: isolatedRecharges,
    messages: isolatedMessages,
    unreadCount,
    shopSettings,
    vipLevels,
    vipClaims: isolatedVipClaims,
    adminOrders,
    adminRecharges,
    adminVipClaims,
    adminBannedUsers,
    adminUserWarnings,
    adminCustomerWallets,
    adminReferrals,
    adminTopReferrers,
    referralCode,
    referredBy,
    customerReferrals,
    referralStats,
    referralWalletHistory,
    isLoadingReferrals,
    referralError,
    refreshCustomerReferrals,
    applyReferralCodeForCurrentUser,
    claimReferralBonuses,
    saveReferralSettings,
    redeemGiftCode,
    listAdminGiftCodes,
    createAdminGiftCode,
    updateAdminGiftCode,
    toggleAdminGiftCode,
    deleteAdminGiftCode,
    fetchAdminGiftCodeRedemptions,
    adminSyncError,
    adminServiceRoleConfigured,
    vipSummary,
    spinWheelSettings,
    spinsUsedToday,
    spinEligibility,
    games,
    paymentAccounts,
    promoSlides,
    isSyncingCloud,
    refreshCloudData,
    unlockAdminSession,
    refreshAdminSnapshot,
    lockAdminSession,
    loginUser,
    logoutUser,
    changePassword,
    updateCustomerAvatar,
    saveGameId,
    removeSavedGameId,
    placeOrder,
    approveOrder,
    processOrder,
    rejectOrder,
    submitRecharge,
    approveRecharge,
    rejectRecharge,
    updateShopSettings,
    saveAvatarPresets,
    updateSpinWheelSettings,
    resetSpinDailyLimits,
    playSpinWheel,
    ticketBalance,
    spinChanceBalance,
    gameSessions,
    hubSpinHistory,
    hubSpinSegments,
    isLoadingGames,
    gamesSchemaNeedsMigration,
    refreshGamesStatus,
    playHubSpinWheel,
    purchaseGameTickets,
    startGameSession,
    completeGameSession,
    fetchAdminSpinChancesOverview,
    adjustAdminSpinChance,
    resetAdminUserSpinsToday,
    verifyAdminPin,
    updateAdminPin,
    updateGame,
    addGameSlot,
    updatePackage,
    addPackage,
    addBlankPackageSlots,
    deletePackage,
    updatePaymentAccount,
    addPaymentAccount,
    deletePaymentAccount,
    restoreDefaultPaymentAccounts,
    addPromoSlide,
    updatePromoSlide,
    deletePromoSlide,
    resetPromoSlides,
    addVipLevel,
    updateVipLevel,
    deleteVipLevel,
    resetVipLevels,
    claimVipBonus,
    resetVipClaim,
    resetAllVipClaims,
    banCustomerAccount,
    unbanCustomerAccount,
    sendCustomerWarning,
    clearCustomerWarning,
    escalateWarningToBan,
    deductCustomerWallet,
    addCustomerWallet,
    deleteCustomerAccount,
    checkTelegramWebhookStatus,
    syncTelegramWebhook,
    markMessageRead,
    markAllMessagesRead,
  };
}
