export type NavTab = 'home' | 'orders' | 'recharge' | 'account';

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
}

export interface GamePackage {
  id: string;
  name: string;
  subLabel?: string;
  priceMmk: number;
  category: 'packs' | 'small_diamond';
  instantDelivery: boolean;
  popular?: boolean;
  image?: string;
  iconBadge?: string;
  badgeText?: string;
  customNote?: string;
  isPlaceholder?: boolean;
  enabled?: boolean;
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
  idLabel: string;
  idPlaceholder: string;
  hasServerId: boolean;
  serverIdLabel?: string;
  serverIdPlaceholder?: string;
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
  status: OrderStatus;
  adminNote?: string;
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
  adminNote?: string;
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
}

export interface UserAccount {
  userId: string;
  name: string;
  phone: string;
  email: string;
  verifiedAt: string;
  lastLoginAt?: string;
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
