export type NavTab = 'home' | 'orders' | 'recharge' | 'games' | 'invite' | 'account';

export type ServerRegion = 'Global' | 'Myanmar';

export type OrderStatus =
  | 'စစ်ဆေးဆဲ'
  | 'လုပ်ဆောင်နေပါသည်'
  | 'အတည်ပြုပြီး'
  | 'ပြီးစီးပါပြီ'
  | 'ပယ်ဖျက်ပြီး';

export type OrderFilter =
  | 'အားလုံး'
  | 'စစ်ဆေးဆဲ'
  | 'လုပ်ဆောင်နေပါသည်'
  | 'အတည်ပြုပြီး'
  | 'ပယ်ဖျက်ပြီး';

export type RechargeFilter =
  | 'အားလုံး'
  | 'စစ်ဆေးဆဲ'
  | 'အတည်ပြုပြီး'
  | 'ပယ်ဖျက်ပြီး';

export type OrdersSubView = 'orders' | 'messages';

export type MessageSubTab = 'inbox' | 'announcements';

export interface BackgroundThemeOption {
  id: string;
  label: string;
  myanmarLabel: string;
  color: string;
  accentEnd?: string;
  bgBase?: string;
  bgGradient?: string;
  cardBg?: string;
  cardBorder?: string;
  glowColor?: string;
}

export interface CustomSupportChannel {
  id: string;
  label: string;
  value: string;
  url?: string;
  enabled?: boolean;
}

export interface SupportContactSettings {
  phone: string;
  phoneEnabled?: boolean;
  viber: string;
  viberEnabled?: boolean;
  facebookLabel: string;
  facebookUrl: string;
  facebookEnabled?: boolean;
  hours?: string;
  extraChannels?: CustomSupportChannel[];
}

export type VipBadgeColor =
  | 'amber'
  | 'sky'
  | 'emerald'
  | 'purple'
  | 'rose'
  | 'stone';

export interface VipTier {
  id: string;
  name: string;
  requiredAmountMmk: number;
  discountPercent: number;
  bonusAmountMmk?: number;
  badgeColor: VipBadgeColor;
  badgeIcon?: string;
  enabled?: boolean;
}

export interface VipClaimRecord {
  id: string;
  userId: string;
  userName?: string;
  userPhone?: string;
  userEmail?: string;
  tierId: string;
  tierName: string;
  bonusAmountMmk: number;
  claimedAt: string;
}

export interface SpinWheelSegment {
  id: string;
  label: string;
  bonusAmountMmk: number;
  weight: number;
  color: string;
  enabled?: boolean;
}

export interface SpinDepositRule {
  id: string;
  minDailyDepositMmk: number;
  spinCount: number;
  enabled?: boolean;
}

export interface SpinWheelSettings {
  schemaVersion?: number;
  enabled: boolean;
  title: string;
  subtitle: string;
  dailyLimitPerUser: number;
  depositRulesEnabled?: boolean;
  maxSpinsPerDay?: number;
  depositRules?: SpinDepositRule[];
  guaranteedSegmentId?: string | null;
  limitsResetAt?: string;
  segments: SpinWheelSegment[];
}

export type SeasonalEffectType =
  | 'christmas'
  | 'thingyan'
  | 'thadingyut'
  | 'newyear'
  | 'none';

export type SeasonalControlMode = 'auto_date' | 'manual' | 'off';

export type SeasonalDensity = 'low' | 'medium' | 'high';

export type SeasonalSpeed = 'slow' | 'normal' | 'fast';

export interface SeasonalPreset {
  id: string;
  name: string;
  subtitle?: string;
  occasionKey?: 'christmas' | 'thingyan' | 'thadingyut' | 'newyear' | 'custom';
  effectType: SeasonalEffectType;
  imageUrl?: string;
  enabled: boolean;
  isBuiltIn?: boolean;
}

export interface SeasonalManagerSettings {
  enabled: boolean;
  mode: SeasonalControlMode;
  activePresetId: string;
  showTopGarland: boolean;
  showAmbientOverlay: boolean;
  showHeroShowcase: boolean;
  density: SeasonalDensity;
  speed: SeasonalSpeed;
  presets: SeasonalPreset[];
}

export interface MainBannerCard {
  id: string;
  enabled: boolean;
  badgeText: string;
  title: string;
  announcementText: string;
  imageUrl?: string;
  seasonalTheme?:
    | 'auto'
    | 'none'
    | 'thingyan'
    | 'christmas'
    | 'thadingyut'
    | 'newyear';
}

export interface MainBannerSettings {
  enabled: boolean;
  badgeText: string;
  title: string;
  announcementText: string;
  imageUrl?: string;
  slideIntervalSeconds?: number;
  cards?: MainBannerCard[];
}

export interface AvatarPreset {
  id: string;
  name: string;
  imageUrl: string;
  isActive: boolean;
  createdAt?: string;
}

export interface ReferralTier {
  id: string;
  requiredFriends: number;
  rewardAmountMmk: number;
}

export interface ReferralSettings {
  enabled: boolean;
  rewardAmountMmk: number;
  minOrderAmountMmk: number;
  tiers: ReferralTier[];
  bannerImageUrl?: string;
}

export type ReferralStatus = 'pending' | 'claimable' | 'credited';

export interface ReferralRecord {
  id: string;
  referrerId: string;
  referrerName?: string;
  referrerCode?: string;
  referredUserId: string;
  referredUserName?: string;
  referredUserPhone?: string;
  rewardAmount: number;
  status: ReferralStatus;
  qualifyingType?: 'order' | 'recharge';
  qualifyingRef?: string;
  qualifyingAmount?: number;
  createdAt: string;
  qualifiedAt?: string;
  creditedAt?: string;
}

export interface WalletHistoryRecord {
  id: string;
  userId: string;
  amountMmk: number;
  entryType: string;
  description: string;
  referenceId?: string;
  createdAt: string;
}

export type GiftCodeStatus = 'Active' | 'Disabled' | 'Expired' | 'Exhausted';
export type GiftCodeType = 'fixed' | 'random_split';

export interface GiftCodeRecord {
  id: string;
  code: string;
  codeType: GiftCodeType;
  amountMmk: number;
  totalPoolMmk: number;
  paidOutMmk: number;
  remainingPoolMmk: number;
  maxUses: number;
  usedCount: number;
  remainingUses: number;
  perUserLimit: number;
  expiresAt: string | null;
  note: string | null;
  isActive: boolean;
  status: GiftCodeStatus;
  createdAt: string;
  updatedAt: string;
}

export interface GiftCodeRedemptionRecord {
  id: string;
  giftCodeId: string;
  code: string;
  userId: string;
  userName?: string | null;
  userPhone?: string | null;
  userEmail?: string | null;
  amountMmk: number;
  previousWallet: number;
  newWallet: number;
  sliceIndex?: number | null;
  createdAt: string;
}

export interface GiftCodeFormInput {
  code: string;
  codeType?: GiftCodeType;
  amountMmk: number;
  totalPoolMmk?: number;
  maxUses: number;
  perUserLimit: number;
  expiresAt?: string | null;
  note?: string | null;
  isActive: boolean;
}

export interface TopReferrerSummary {
  referrerId: string;
  referrerName: string;
  referralCode?: string;
  totalInvited: number;
  claimableCount?: number;
  pendingCount?: number;
  creditedCount: number;
  totalEarnedMmk: number;
}

export interface CustomerReferralStats {
  totalInvited: number;
  claimableCount: number;
  claimableAmountMmk: number;
  pendingCount: number;
  claimedCount: number;
  successfulFriends: number;
  totalEarnedMmk: number;
}

export interface ShopSettings {
  shopName: string;
  shopTagline: string;
  shopBio: string;
  shopLogo?: string;
  bgColor?: string;
  adminPinHash?: string;
  supportContact?: SupportContactSettings;
  vipLevels?: VipTier[];
  spinWheel?: SpinWheelSettings;
  mainBanner?: MainBannerSettings;
  newsEvents?: NewsEventItem[];
  seasonalManager?: SeasonalManagerSettings;
  avatarPresets?: AvatarPreset[];
  referralSettings?: ReferralSettings;
  gamesHubSettings?: GamesHubSettings;
}

export type MiniGameId =
  | 'spinWheel'
  | 'diamondRainCatch'
  | 'lanternSkyRunner'
  | 'lethweiComboClash'
  | 'thingyanSplashBattle'
  | 'heroMemoryMatch';

export type ActiveMiniGameId =
  | 'spinWheel'
  | 'diamondRainCatch'
  | 'lanternSkyRunner'
  | 'lethweiComboClash'
  | 'thingyanSplashBattle';

export type TicketPackId = 'single' | 'pack5' | 'pack10';
export type GameRewardTier = 'none' | 'bronze' | 'silver' | 'gold';

export type HubSpinPrizeType = 'none' | 'wallet' | 'ticket' | 'spin_chance';
export type HubSpinEntryType =
  | 'lucky_spin'
  | 'recharge_spin'
  | 'admin_spin'
  | 'spin_chance'
  | 'ticket';

export interface HubSpinSegment {
  id: string;
  label: string;
  myanmarLabel: string;
  shortLabel: string;
  prizeType: HubSpinPrizeType;
  rewardMmk: number;
  ticketsAwarded: number;
  chancesAwarded: number;
  weight: number; // Relative weight or percentage
  color: string;
  accentColor: string;
}

export interface HubSpinHistoryRecord {
  id: string;
  userId: string;
  userName?: string | null;
  userPhone?: string | null;
  userEmail?: string | null;
  entryType: HubSpinEntryType;
  entryCost: number;
  segmentId: string;
  segmentLabel: string;
  prizeType: HubSpinPrizeType;
  rewardMmk: number;
  ticketsAwarded: number;
  chancesAwarded: number;
  previousWallet: number;
  newWallet: number;
  previousTickets: number;
  newTickets: number;
  previousChances: number;
  newChances: number;
  requestId?: string | null;
  createdAt: string;
}

export interface SpinChanceGrantRecord {
  id: string;
  targetUserId: string;
  targetName?: string | null;
  targetPhone?: string | null;
  targetEmail?: string | null;
  delta: number;
  balanceBefore: number;
  balanceAfter: number;
  reason?: string | null;
  grantedBy: string;
  requestId?: string | null;
  createdAt: string;
}

export interface SpinChanceAccountSummary {
  userId: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  walletBalance: number;
  spinChanceBalance: number;
  ticketBalance: number;
  lastLoginAt?: string | null;
  todayApprovedDepositMmk?: number;
  earnedSpinsToday?: number;
  spinsUsedToday?: number;
  adminBonusSpinsToday?: number;
  remainingSpinsToday?: number;
  maxSpinsPerDay?: number;
}

export interface TicketPackConfig {
  id: TicketPackId;
  tickets: number;
  priceMmk: number;
  label: string;
  subLabel: string;
  savingsMmk?: number;
}

export interface MiniGameConfig {
  id: MiniGameId;
  name: string;
  myanmarName: string;
  subtitle: string;
  howToPlay: string;
  durationSec: number;
  enabled: boolean;
  ticketCost: number;
  tierThresholds: {
    bronze: number; // >= 1000 pts => 100 MMK
    silver: number; // >= 5000 pts => 500 MMK
    gold: number;   // >= 10000 pts => 1000 MMK (hard cap)
  };
  maxPossibleScore: number;
  minDurationMs: number;
  accentHex: string;
}

export interface GameSessionSummary {
  id: string;
  gameId: MiniGameId;
  status: 'active' | 'completed';
  score: number | null;
  rewardTier: GameRewardTier | null;
  rewardMmk: number;
  startedAt: string;
  completedAt: string | null;
}

export interface GamesHubSettings {
  globalEnabled: boolean;
  updatedAt: string;
  games: Partial<Record<MiniGameId, MiniGameConfig>> & Record<ActiveMiniGameId, MiniGameConfig>;
}

export type GameInputMode =
  | 'id_only'
  | 'id_server'
  | 'username_only'
  | 'server_only'
  | 'none';

export type GameLookupCode =
  | 'mlbb'
  | 'pubg'
  | 'freefire'
  | 'hok'
  | 'roblox'
  | 'sausageman'
  | 'hsr'
  | 'genshin'
  | 'bloodstrike'
  | 'codm'
  | 'valorant'
  | 'mcgg'
  | 'aov'
  | 'none';

export interface GamePackage {
  id: string;
  name: string;
  subLabel?: string;
  priceMmk: number;
  category: 'packs' | 'small_diamond';
  sectionHeading?: string;
  instantDelivery: boolean;
  popular?: boolean;
  image?: string;
  iconBadge?: string;
  badgeText?: string;
  customNote?: string;
  isPlaceholder?: boolean;
  enabled?: boolean;
  inputMode?: GameInputMode;
  idLabel?: string;
  idPlaceholder?: string;
  serverIdLabel?: string;
  serverIdPlaceholder?: string;
}

export interface GameItem {
  id: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  currencyName: string;
  image?: string;
  iconBadge?: string;
  accentColor: string;
  isNewsCard?: boolean;
  isPlaceholder?: boolean;
  enabled?: boolean;
  inputMode?: GameInputMode;
  lookupCode?: GameLookupCode;
  idLabel: string;
  idPlaceholder: string;
  hasServerId: boolean;
  serverIdLabel?: string;
  serverIdPlaceholder?: string;
  sectionHeadings?: string[];
  packages: Record<ServerRegion, GamePackage[]>;
}

export interface PromoSlide {
  id: string;
  kicker: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  actionType: 'game' | 'recharge' | 'news';
  targetGameId?: string;
  image?: string;
}

export interface PaymentAccount {
  id: string;
  provider: string;
  accountNumber: string;
  accountName: string;
  shortCode: string;
  brandBg: string;
  brandText: string;
  guideSteps: string[];
  logoUrl?: string;
  enabled?: boolean;
  isCustom?: boolean;
}

export interface SavedGameId {
  gameId: string;
  userId: string;
  serverId?: string;
  updatedAt: string;
}

export interface OrderRecord {
  id: string;
  orderNo: string;
  userId?: string;
  userName?: string;
  userPhone?: string;
  userEmail?: string;
  gameId: string;
  gameTitle: string;
  serverRegion: ServerRegion;
  packageId: string;
  packageName: string;
  quantity: number;
  unitPriceMmk: number;
  originalPriceMmk?: number;
  discountPercent?: number;
  discountAmountMmk?: number;
  vipLevelName?: string;
  totalPriceMmk: number;
  gameUserId: string;
  gameServerId?: string;
  playerName?: string;
  inputMode?: GameInputMode;
  idLabel?: string;
  serverIdLabel?: string;
  status: OrderStatus;
  adminNote?: string;
  reviewedBy?: string;
  reviewedAtIso?: string;
  createdAt: string;
}

export interface RechargeRecord {
  id: string;
  rechargeNo: string;
  userId?: string;
  userName?: string;
  userPhone?: string;
  userEmail?: string;
  amountMmk: number;
  provider: string;
  accountNumber: string;
  screenshotPreview?: string;
  screenshotName?: string;
  status: OrderStatus;
  credited?: boolean;
  adminNote?: string;
  reviewedBy?: string;
  createdAt: string;
  createdAtIso?: string;
  reviewedAtIso?: string;
}

export interface InboxMessage {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  kind: 'order' | 'recharge' | 'warning' | 'system';
  warningLevel?: UserWarningLevel;
  entityType?: 'order' | 'recharge' | 'warning';
  entityId?: string;
  entityCode?: string;
  entityStatus?: OrderStatus;
  entityNote?: string;
  userId?: string;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  dateLabel: string;
  category: string;
}

export interface NewsEventItem {
  id: string;
  gameName: string;
  title: string;
  summary: string;
  dateRange: string;
  highlight: string;
  targetGameId?: string;
  ctaLabel?: string;
}

export interface UserAccount {
  userId: string;
  name: string;
  phone: string;
  email: string;
  verifiedAt: string;
  lastLoginAt?: string;
  avatarId?: string;
  avatarUrl?: string;
  referralCode?: string;
  referredBy?: string;
}

export interface BannedUserRecord {
  id: string;
  userId?: string;
  email?: string;
  phone?: string;
  userName?: string;
  reason: string;
  bannedBy?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
}

export type UserWarningLevel = 1 | 2;

export interface UserWarningRecord {
  id: string;
  userId?: string;
  email?: string;
  phone?: string;
  userName?: string;
  warningLevel: UserWarningLevel;
  reason: string;
  customMessage?: string;
  sentBy?: string;
  isActive: boolean;
  createdAt: string;
  createdAtIso?: string;
  updatedAt?: string;
}

export interface CustomerWalletRecord {
  userId: string;
  userName?: string;
  userPhone?: string;
  userEmail?: string;
  walletBalance: number;
  lastLoginAt?: string;
  isProtectedAdmin?: boolean;
}

export interface TelegramWebhookStatus {
  configured: boolean;
  webhookUrl: string;
  expectedWebhookUrl?: string;
  pendingUpdateCount: number;
  lastErrorMessage?: string;
  secretConfigured: boolean;
}

export interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'warn' | 'error';
}
