/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Ban, Loader2 } from 'lucide-react';
import { BottomNav } from './components/BottomNav';
import { HomeView } from './components/HomeView';
import { DEFAULT_REFERRAL_SETTINGS } from './utils/referral';
import { DailyPWAInstallPrompt } from './components/PWAInstallButton';
import { GlobalErrorBanner } from './components/ErrorFixHelper';
import { SeasonalAmbientOverlay } from './components/SeasonalStorefrontLayer';
import { SpinWheelFloatingWidget } from './components/SpinWheelWidget';
import { ToastContainer } from './components/ToastContainer';
import { TopHeader } from './components/TopHeader';
import { useStoreState } from './hooks/useStoreState';
import type {
  ActiveMiniGameId,
  GameItem,
  GamePackage,
  NavTab,
  OrdersSubView,
  PaymentAccount,
  ServerRegion,
  ToastItem,
} from './types/store';
import { resolveGameInputConfig } from './utils/gameInput';
import { sanitizeGamesHubSettings } from './utils/gamesHub';
import { formatAccountBannedMessage } from './utils/ban';
import { applyStoreThemeToDocument } from './utils/storeTheme';

// Lazy-loaded tabs & heavy modals so Storefront (Home) loads instantaneously
const AccountView = lazy(() =>
  import('./components/AccountView').then((m) => ({ default: m.AccountView })),
);
const AdminPanelModal = lazy(() =>
  import('./components/AdminPanelModal').then((m) => ({ default: m.AdminPanelModal })),
);
const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal })),
);
const GameDetailView = lazy(() =>
  import('./components/GameDetailView').then((m) => ({ default: m.GameDetailView })),
);
const GamesHubView = lazy(() =>
  import('./components/gamesHub/GamesHubView').then((m) => ({ default: m.GamesHubView })),
);
const InviteView = lazy(() =>
  import('./components/InviteView').then((m) => ({ default: m.InviteView })),
);
const OrdersView = lazy(() =>
  import('./components/OrdersView').then((m) => ({ default: m.OrdersView })),
);
const PurchaseModal = lazy(() =>
  import('./components/PurchaseModal').then((m) => ({ default: m.PurchaseModal })),
);
const RechargeView = lazy(() =>
  import('./components/RechargeView').then((m) => ({ default: m.RechargeView })),
);
const GuideModal = lazy(() =>
  import('./components/InfoModals').then((m) => ({ default: m.GuideModal })),
);
const SupportModal = lazy(() =>
  import('./components/InfoModals').then((m) => ({ default: m.SupportModal })),
);
const NewsEventsModal = lazy(() =>
  import('./components/InfoModals').then((m) => ({ default: m.NewsEventsModal })),
);
const PaymentGuideModal = lazy(() =>
  import('./components/InfoModals').then((m) => ({ default: m.PaymentGuideModal })),
);

function TabLoadingFallback() {
  return (
    <div className="flex items-center justify-center py-16 text-[var(--theme-page-ink-muted)]">
      <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-xs font-semibold">
        <Loader2 className="w-4 h-4 animate-spin text-[var(--theme-accent-text)]" />
        <span>Loading...</span>
      </div>
    </div>
  );
}

export default function App() {
  const store = useStoreState();

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [pendingHubGameId, setPendingHubGameId] = useState<ActiveMiniGameId | null>(null);
  const [activeHubGameId, setActiveHubGameId] = useState<ActiveMiniGameId | null>(null);
  const [spinWidgetDismissed, setSpinWidgetDismissed] = useState(false);
  const [ordersSubView, setOrdersSubView] = useState<OrdersSubView>('orders');
  const [rechargeHistoryOpen, setRechargeHistoryOpen] = useState(false);

  const [purchaseTarget, setPurchaseTarget] = useState<{
    gameId: string;
    pkg: GamePackage;
    server: ServerRegion;
  } | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [guideModalOpen, setGuideModalOpen] = useState(false);
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [newsModalOpen, setNewsModalOpen] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [paymentGuideAccount, setPaymentGuideAccount] = useState<PaymentAccount | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [orderTelegramNotice, setOrderTelegramNotice] = useState<{
    tone: 'error' | 'warn';
    message: string;
  } | null>(null);

  const safeGames = Array.isArray(store.games) ? store.games : [];
  const safeOrders = Array.isArray(store.orders) ? store.orders : [];
  const safeRecharges = Array.isArray(store.recharges) ? store.recharges : [];
  const safeMessages = Array.isArray(store.messages) ? store.messages : [];
  const safePaymentAccounts = Array.isArray(store.paymentAccounts) ? store.paymentAccounts : [];
  const safePromoSlides = Array.isArray(store.promoSlides) ? store.promoSlides : [];
  const safeVipLevels = Array.isArray(store.vipLevels) ? store.vipLevels : [];
  const safeVipClaims = Array.isArray(store.vipClaims) ? store.vipClaims : [];
  const safeSavedIds = store.savedIds || {};

  const selectedGame =
    safeGames.find((g) => g.id === selectedGameId) || null;
  const purchaseGame = purchaseTarget
    ? safeGames.find((g) => g.id === purchaseTarget.gameId) || null
    : null;

  useEffect(() => {
    const name = store.shopSettings?.shopName || 'Yan Yan Gaming Shop';
    const tagline = store.shopSettings?.shopTagline || 'Game Top-Up Store';
    document.title = `${name} — ${tagline}`;
  }, [store.shopSettings?.shopName, store.shopSettings?.shopTagline]);

  useEffect(() => {
    applyStoreThemeToDocument(store.shopSettings?.bgColor);
  }, [store.shopSettings?.bgColor]);

  useEffect(() => {
    const logoUrl = store.shopSettings?.shopLogo?.trim();
    const appleHref = logoUrl || '/apple-touch-icon.png';
    const iconHref = logoUrl || '/pwa-192x192.png';

    const appleLink = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (appleLink && appleLink.getAttribute('href') !== appleHref) {
      appleLink.setAttribute('href', appleHref);
    }
    const iconLinks = document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]');
    iconLinks.forEach((linkEl) => {
      if (linkEl.getAttribute('href') !== iconHref) {
        linkEl.setAttribute('href', iconHref);
      }
    });
  }, [store.shopSettings?.shopLogo]);

  const toastTimersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const notify = useCallback(
    (message: string, tone: ToastItem['tone'] = 'info') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const isAlert = tone === 'error' || tone === 'warn';
      if (isAlert) {
        toastTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
        toastTimersRef.current.clear();
        setToasts([{ id, message, tone }]);
      } else {
        setToasts((prev) => {
          const withoutAlerts = prev.filter((t) => t.tone !== 'error' && t.tone !== 'warn');
          return [...withoutAlerts.slice(-1), { id, message, tone }];
        });
      }
      const durationMs = isAlert ? 7500 : 3800;
      const timerId = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
      toastTimersRef.current.set(id, timerId);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    const timerId = toastTimersRef.current.get(id);
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const checkHash = () => {
      if (window.location.hash === '#admin') {
        setAdminModalOpen(true);
        window.history.replaceState(
          null,
          '',
          window.location.pathname + window.location.search,
        );
      }
    };
    checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, []);

  const refreshCloudRef = useRef(store.refreshCloudData);
  const userRef = useRef(store.user);
  refreshCloudRef.current = store.refreshCloudData;
  userRef.current = store.user;

  const handleNavigateTab = useCallback((tab: NavTab) => {
    setActiveTab(tab);
    setPendingHubGameId(null);
    if (tab !== 'home') {
      setSelectedGameId(null);
    }
    if (tab === 'home') {
      setSelectedGameId(null);
    }
    if (tab === 'recharge') {
      setRechargeHistoryOpen(false);
    }
    if (tab === 'orders' || tab === 'recharge' || tab === 'games') {
      void refreshCloudRef.current(userRef.current, {
        silent: true,
        force: tab === 'recharge' || tab === 'orders',
      });
    }
  }, []);

  const handleOpenSpinWheelFromHome = useCallback(() => {
    setSelectedGameId(null);
    setPendingHubGameId('spinWheel');
    setActiveTab('games');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    void refreshCloudRef.current(userRef.current, { silent: true });
  }, []);

  const handleForceRefresh = useCallback(() => {
    return refreshCloudRef.current(userRef.current, { force: true });
  }, []);

  const handleNavigateOrders = useCallback((subView: OrdersSubView) => {
    setOrdersSubView(subView);
    setSelectedGameId(null);
    setActiveTab('orders');
  }, []);

  const handleSelectGame = useCallback((game: GameItem) => {
    setSelectedGameId(game.id);
    setActiveTab('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleConfirmPurchase = useCallback(
    async (params: {
      gameUserId: string;
      gameServerId?: string;
      playerName?: string;
      quantity: number;
      saveIdChecked: boolean;
    }) => {
      if (!purchaseTarget || !purchaseGame) return;

      const gameInputConfig = resolveGameInputConfig(purchaseGame, purchaseTarget.pkg);
      if (params.saveIdChecked && gameInputConfig.hasAnyInput) {
        store.saveGameId(
          purchaseGame.id,
          params.gameUserId,
          gameInputConfig.inputMode === 'server_only'
            ? params.gameUserId
            : params.gameServerId,
        );
      }

      setOrderTelegramNotice(null);

      try {
        const created = await store.placeOrder({
          gameId: purchaseGame.id,
          gameTitle: purchaseGame.title,
          serverRegion: purchaseTarget.server,
          packageId: purchaseTarget.pkg.id,
          packageName: purchaseTarget.pkg.name,
          quantity: params.quantity,
          unitPriceMmk: purchaseTarget.pkg.priceMmk,
          gameUserId: params.gameUserId,
          gameServerId: params.gameServerId,
          playerName: params.playerName,
          inputMode: gameInputConfig.inputMode,
          idLabel: gameInputConfig.showPrimaryInput
            ? gameInputConfig.primaryLabel
            : undefined,
          serverIdLabel: gameInputConfig.showServerInput
            ? gameInputConfig.serverLabel
            : undefined,
          onTelegramResult: (tg) => {
            if (!tg.ok) {
              const msg = `Telegram Error: ${tg.error || 'Telegram Bot ဆီ Order message မပို့နိုင်ပါ။'}`;
              notify(msg, 'error');
              setOrderTelegramNotice({ tone: 'error', message: msg });
            }
          },
        });

        if (!created) {
          notify('Wallet လက်ကျန်ငွေ မလုံလောက်ပါ။', 'error');
          return;
        }

        setPurchaseTarget(null);
        notify(
          `Order ${created.orderNo} တင်သွင်းပြီးပါပြီ! Admin အတည်ပြုရန် စောင့်ဆိုင်းနေပါသည်။`,
          'success',
        );

        setOrdersSubView('orders');
        setSelectedGameId(null);
        setActiveTab('orders');
      } catch (err) {
        const errMsg =
          err instanceof Error && err.message
            ? err.message
            : 'Order တင်သွင်းရာတွင် အမှားဖြစ်ပေါ်ပါသည်။';
        notify(errMsg, 'error');
        setOrderTelegramNotice({ tone: 'error', message: errMsg });
      }
    },
    [purchaseTarget, purchaseGame, store, notify],
  );

  return (
    <div className="luxury-app-shell relative min-h-screen bg-[var(--bg-page)] text-[var(--theme-page-ink)] pb-20 md:pb-10 transition-colors duration-200">
      <SeasonalAmbientOverlay seasonalManager={store.shopSettings?.seasonalManager} />
      <TopHeader
        activeTab={activeTab}
        walletBalance={store.walletBalance}
        user={store.user}
        unreadCount={store.unreadCount}
        shopSettings={store.shopSettings}
        onNavigate={handleNavigateTab}
        onQuickRecharge={() => {
          setRechargeHistoryOpen(false);
          setSelectedGameId(null);
          setActiveTab('recharge');
        }}
        onOpenAuth={() => setAuthModalOpen(true)}
        onSecretTrigger={() => setAdminModalOpen(true)}
      />

      <main className="relative z-10 max-w-[430px] md:max-w-5xl mx-auto px-3 md:px-6 pt-3 md:pt-5">
        {store.user && store.banStatus?.isActive && (
          <div
            role="alert"
            className="mb-3 rounded-2xl bg-red-50 border border-red-300 px-3.5 py-3 flex items-start gap-2.5 text-red-900 shadow-xs"
          >
            <Ban className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-extrabold text-red-700">
                Account Banned due to Suspicious Activity
              </div>
              <p className="text-[11px] leading-relaxed text-red-800">
                {formatAccountBannedMessage(store.banStatus.reason)}
              </p>
            </div>
          </div>
        )}

        {activeTab === 'home' && selectedGame && (
          <Suspense fallback={<TabLoadingFallback />}>
            <GameDetailView
              game={selectedGame}
              games={safeGames}
              savedId={safeSavedIds[selectedGame.id]}
              vipTier={store.vipSummary?.currentTier || null}
              onBack={() => setSelectedGameId(null)}
              onGoHome={() => setSelectedGameId(null)}
              onSwitchGame={(game) => setSelectedGameId(game.id)}
              onSelectPackage={(pkg, server) =>
                setPurchaseTarget({ gameId: selectedGame.id, pkg, server })
              }
            />
          </Suspense>
        )}

        {activeTab === 'home' && !selectedGame && (
          <HomeView
            games={safeGames}
            promoSlides={safePromoSlides}
            shopSettings={store.shopSettings}
            unreadCount={store.unreadCount}
            onSelectGame={handleSelectGame}
            onOpenGuide={() => setGuideModalOpen(true)}
            onOpenSupport={() => setSupportModalOpen(true)}
            onOpenNewsEvents={() => setNewsModalOpen(true)}
            onNavigateOrders={handleNavigateOrders}
            onNavigateTab={handleNavigateTab}
          />
        )}

        <Suspense fallback={<TabLoadingFallback />}>
          {activeTab === 'orders' && (
            <OrdersView
              key={store.user?.userId || 'guest'}
              subView={ordersSubView}
              orders={safeOrders}
              messages={safeMessages}
              warnings={store.userWarnings}
              unreadCount={store.unreadCount}
              isRefreshing={store.isSyncingCloud}
              telegramNotice={orderTelegramNotice}
              onDismissTelegramNotice={() => setOrderTelegramNotice(null)}
              onRefresh={handleForceRefresh}
              onChangeSubView={setOrdersSubView}
              onMarkMessageRead={store.markMessageRead}
              onMarkAllRead={store.markAllMessagesRead}
              onGoShop={() => handleNavigateTab('home')}
              onNotify={notify}
            />
          )}

          {activeTab === 'recharge' && (
            <RechargeView
              key={`${store.user?.userId || 'guest'}-${rechargeHistoryOpen ? 'history' : 'form'}`}
              user={store.user}
              banStatus={store.banStatus}
              walletBalance={store.walletBalance}
              recharges={safeRecharges}
              paymentAccounts={safePaymentAccounts}
              initialShowHistory={rechargeHistoryOpen}
              isRefreshing={store.isSyncingCloud}
              onRefresh={handleForceRefresh}
              onSubmitRecharge={async (params) => {
                await store.submitRecharge({
                  amountMmk: params.amountMmk,
                  provider: params.provider,
                  accountNumber: params.accountNumber,
                  receiptFile: params.receiptFile,
                  precompressedBlob: params.precompressedBlob,
                  precompressedBlobPromise: params.precompressedBlobPromise,
                  screenshotPreview: params.screenshotPreview,
                  screenshotName: params.screenshotName,
                  clientRequestId: params.clientRequestId,
                  onTelegramResult: (tg) => {
                    params.onTelegramResult?.(tg);
                    if (!tg.ok) {
                      notify(
                        `Telegram Error: ${tg.error || 'Telegram Bot ဆီ message မပို့နိုင်ပါ။'}`,
                        'error',
                      );
                    } else if (tg.fallbackToText) {
                      notify(
                        `Telegram သို့ စာသား + Receipt link ဖြင့် ပို့ပြီးပါပြီ (${tg.warning || 'receipt photo unreachable'})`,
                        'warn',
                      );
                    }
                  },
                });
                notify('Recharge တင်သွင်းမှု လက်ခံရရှိပါပြီ။ Admin စစ်ဆေးနေပါသည်။', 'success');
              }}
              onOpenPaymentGuide={(account) => setPaymentGuideAccount(account)}
              onRequireLogin={() => setAuthModalOpen(true)}
              onNotify={notify}
            />
          )}

          {activeTab === 'games' && (
            <GamesHubView
              settings={store.shopSettings.gamesHubSettings}
              spinWheelSettings={store.spinWheelSettings}
              spinEligibility={store.spinEligibility}
              user={store.user}
              walletBalance={store.walletBalance}
              ticketBalance={store.ticketBalance}
              spinChanceBalance={
                store.spinEligibility?.remainingSpinsToday ?? store.spinChanceBalance
              }
              recentSessions={store.gameSessions}
              recentSpins={store.hubSpinHistory}
              spinSegments={store.hubSpinSegments || []}
              isLoadingGames={store.isLoadingGames}
              initialActiveGameId={pendingHubGameId}
              onConsumeInitialActiveGame={() => setPendingHubGameId(null)}
              onActiveGameChange={setActiveHubGameId}
              onRefreshGames={store.refreshGamesStatus}
              onBuyTickets={store.purchaseGameTickets}
              onPlaySpinWheel={store.playHubSpinWheel}
              onStartGameSession={store.startGameSession}
              onCompleteGameSession={store.completeGameSession}
              onNavigateRecharge={() => handleNavigateTab('recharge')}
              onRequireLogin={() => setAuthModalOpen(true)}
              onNotify={notify}
            />
          )}

          {activeTab === 'invite' && (
            <InviteView
              user={store.user}
              walletBalance={store.walletBalance}
              referralCode={store.referralCode}
              referredBy={store.referredBy}
              settings={store.shopSettings.referralSettings || DEFAULT_REFERRAL_SETTINGS}
              referrals={store.customerReferrals}
              stats={store.referralStats}
              walletHistory={store.referralWalletHistory}
              isLoading={store.isLoadingReferrals}
              referralError={store.referralError}
              onRefresh={store.refreshCustomerReferrals}
              onApplyReferralCode={store.applyReferralCodeForCurrentUser}
              onClaimBonuses={store.claimReferralBonuses}
              onRedeemGiftCode={store.redeemGiftCode}
              onOpenAuth={() => setAuthModalOpen(true)}
              onNotify={notify}
            />
          )}

          {activeTab === 'account' && (
            <AccountView
              user={store.user}
              banStatus={store.banStatus}
              warnings={store.userWarnings}
              walletBalance={store.walletBalance}
              ordersCount={safeOrders.length}
              rechargesCount={safeRecharges.length}
              unreadCount={store.unreadCount}
              savedIds={safeSavedIds}
              games={safeGames}
              shopSettings={store.shopSettings}
              vipSummary={store.vipSummary}
              onClaimVipBonus={store.claimVipBonus}
              onChangePassword={store.changePassword}
              onUpdateAvatar={store.updateCustomerAvatar}
              onOpenAuth={() => setAuthModalOpen(true)}
              onLogout={store.logoutUser}
              onNavigateTab={handleNavigateTab}
              onNavigateOrders={handleNavigateOrders}
              onRemoveSavedId={store.removeSavedGameId}
              onNotify={notify}
            />
          )}
        </Suspense>
      </main>

      <BottomNav
        activeTab={activeTab}
        unreadCount={store.unreadCount}
        onSelectTab={handleNavigateTab}
      />

      <Suspense fallback={null}>
        {purchaseTarget && purchaseGame && (
          <PurchaseModal
            isOpen
            game={purchaseGame}
            pkg={purchaseTarget.pkg}
            server={purchaseTarget.server || 'Global'}
            user={store.user}
            banStatus={store.banStatus}
            walletBalance={store.walletBalance}
            savedId={safeSavedIds[purchaseGame.id]}
            vipTier={store.vipSummary?.currentTier || null}
            nextVipTier={store.vipSummary?.nextTier || null}
            remainingToNextMmk={store.vipSummary?.remainingToNextMmk ?? 0}
            onClose={() => setPurchaseTarget(null)}
            onSaveId={store.saveGameId}
            onConfirmPurchase={handleConfirmPurchase}
            onGoToRecharge={() => {
              setPurchaseTarget(null);
              setSelectedGameId(null);
              setActiveTab('recharge');
            }}
            onRequireLogin={() => setAuthModalOpen(true)}
            onNotify={notify}
          />
        )}

        {authModalOpen && (
          <AuthModal
            isOpen
            onClose={() => setAuthModalOpen(false)}
            onSuccess={(account, cloudBal) => store.loginUser(account, cloudBal)}
            onNotify={notify}
          />
        )}

        {guideModalOpen && (
          <GuideModal isOpen onClose={() => setGuideModalOpen(false)} />
        )}
        {supportModalOpen && (
          <SupportModal
            isOpen
            shopSettings={store.shopSettings}
            onClose={() => setSupportModalOpen(false)}
            onNotify={notify}
          />
        )}
        {newsModalOpen && (
          <NewsEventsModal
            isOpen
            games={safeGames}
            newsEvents={store.shopSettings.newsEvents}
            onClose={() => setNewsModalOpen(false)}
            onSelectGame={handleSelectGame}
          />
        )}
        {paymentGuideAccount && (
          <PaymentGuideModal
            account={paymentGuideAccount}
            onClose={() => setPaymentGuideAccount(null)}
          />
        )}

        {adminModalOpen && (
          <AdminPanelModal
            isOpen
            currentUser={store.user}
            isSyncingCloud={store.isSyncingCloud}
            adminSyncError={store.adminSyncError}
            adminServiceRoleConfigured={store.adminServiceRoleConfigured}
            recharges={store.adminRecharges}
            orders={store.adminOrders}
            shopSettings={store.shopSettings}
            games={safeGames}
            paymentAccounts={safePaymentAccounts}
            promoSlides={safePromoSlides}
            onClose={() => {
              store.lockAdminSession();
              setAdminModalOpen(false);
            }}
            onRefreshCloud={store.refreshAdminSnapshot}
            onUnlockAdmin={store.unlockAdminSession}
            onLockAdmin={store.lockAdminSession}
            onVerifyAdminPin={store.verifyAdminPin}
            onApproveRecharge={store.approveRecharge}
            onRejectRecharge={store.rejectRecharge}
            onApproveOrder={store.approveOrder}
            onProcessOrder={store.processOrder}
            onRejectOrder={store.rejectOrder}
            onUpdateShopSettings={store.updateShopSettings}
            onSaveAvatarPresets={store.saveAvatarPresets}
            adminReferrals={store.adminReferrals}
            adminTopReferrers={store.adminTopReferrers}
            onSaveReferralSettings={store.saveReferralSettings}
            onListGiftCodes={store.listAdminGiftCodes}
            onCreateGiftCode={store.createAdminGiftCode}
            onUpdateGiftCode={store.updateAdminGiftCode}
            onToggleGiftCode={store.toggleAdminGiftCode}
            onDeleteGiftCode={store.deleteAdminGiftCode}
            onFetchGiftCodeRedemptions={store.fetchAdminGiftCodeRedemptions}
            onFetchSpinChancesOverview={store.fetchAdminSpinChancesOverview}
            onAdjustSpinChance={store.adjustAdminSpinChance}
            onResetUserSpinsToday={store.resetAdminUserSpinsToday}
            onUpdateAdminPin={store.updateAdminPin}
            onUpdateGame={store.updateGame}
            onAddGameSlot={store.addGameSlot}
            onUpdatePackage={store.updatePackage}
            onAddPackage={store.addPackage}
            onAddBlankPackageSlots={store.addBlankPackageSlots}
            onDeletePackage={store.deletePackage}
            onUpdatePaymentAccount={store.updatePaymentAccount}
            onAddPaymentAccount={store.addPaymentAccount}
            onDeletePaymentAccount={store.deletePaymentAccount}
            onRestoreDefaultPaymentAccounts={store.restoreDefaultPaymentAccounts}
            onAddPromoSlide={store.addPromoSlide}
            onUpdatePromoSlide={store.updatePromoSlide}
            onDeletePromoSlide={store.deletePromoSlide}
            onResetPromoSlides={store.resetPromoSlides}
            vipLevels={safeVipLevels}
            vipClaims={store.adminVipClaims}
            onAddVipLevel={store.addVipLevel}
            onUpdateVipLevel={store.updateVipLevel}
            onDeleteVipLevel={store.deleteVipLevel}
            onResetVipLevels={store.resetVipLevels}
            onResetVipClaim={store.resetVipClaim}
            onResetAllVipClaims={store.resetAllVipClaims}
            spinWheelSettings={store.spinWheelSettings}
            onUpdateSpinWheelSettings={store.updateSpinWheelSettings}
            onResetSpinDailyLimits={store.resetSpinDailyLimits}
            bannedUsers={store.adminBannedUsers}
            onBanUser={store.banCustomerAccount}
            onUnbanUser={store.unbanCustomerAccount}
            userWarnings={store.adminUserWarnings}
            onSendWarning={store.sendCustomerWarning}
            onClearWarning={store.clearCustomerWarning}
            onEscalateWarningToBan={store.escalateWarningToBan}
            customerWallets={store.adminCustomerWallets}
            onDeductWallet={store.deductCustomerWallet}
            onAddWallet={store.addCustomerWallet}
            onDeleteUserAccount={store.deleteCustomerAccount}
            onCheckTelegramWebhook={store.checkTelegramWebhookStatus}
            onSyncTelegramWebhook={store.syncTelegramWebhook}
            onNotify={notify}
          />
        )}
      </Suspense>

      {(() => {
        const gamesHubCfg = sanitizeGamesHubSettings(store.shopSettings?.gamesHubSettings);
        const anyModalOpen =
          adminModalOpen ||
          authModalOpen ||
          Boolean(purchaseTarget) ||
          guideModalOpen ||
          supportModalOpen ||
          newsModalOpen ||
          Boolean(paymentGuideAccount);
        const onActiveHubGame =
          activeTab === 'games' &&
          (activeHubGameId !== null || pendingHubGameId !== null);
        const canShowSpinWidget =
          !spinWidgetDismissed &&
          !anyModalOpen &&
          !onActiveHubGame &&
          store.spinWheelSettings.enabled !== false &&
          gamesHubCfg.globalEnabled &&
          gamesHubCfg.games.spinWheel.enabled !== false;

        return canShowSpinWidget ? (
          <SpinWheelFloatingWidget
            settings={store.spinWheelSettings}
            eligibility={store.spinEligibility}
            onOpen={handleOpenSpinWheelFromHome}
            onDismiss={() => setSpinWidgetDismissed(true)}
          />
        ) : null;
      })()}

      <DailyPWAInstallPrompt
        shopName={store.shopSettings?.shopName}
        shopLogo={store.shopSettings?.shopLogo}
        onNotify={notify}
      />

      <GlobalErrorBanner onNotify={notify} />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
