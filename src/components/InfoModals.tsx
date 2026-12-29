import {
  BookOpen,
  ChevronRight,
  Copy,
  Headphones,
  MessageCircle,
  Newspaper,
  Phone,
  X,
} from 'lucide-react';
import { TOPUP_GUIDE_STEPS } from '../data/catalog';
import type {
  GameItem,
  NewsEventItem,
  PaymentAccount,
  ShopSettings,
} from '../types/store';
import { resolveNewsEvents } from '../utils/newsAndBanner';
import {
  buildTelHref,
  buildViberHref,
  isTelegramChannel,
  resolveChannelHref,
  resolveSupportContact,
} from '../utils/supportContact';

function ModalFrame({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4"
    >
      <div className="relative z-10 pointer-events-auto w-full max-w-[430px] sm:max-w-lg bg-[var(--bg-page)] rounded-t-3xl sm:rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden max-h-[88vh] flex flex-col">
        <div className="sm:hidden w-10 h-1.5 bg-[var(--border-strong)] rounded-full mx-auto mt-2.5" />
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-soft)] bg-[var(--bg-surface)]">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[var(--ink-main)] truncate">{title}</h2>
            {subtitle && (
              <p className="text-[11px] text-[var(--ink-muted)] truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 overflow-y-auto space-y-3">{children}</div>
      </div>
    </div>
  );
}

export function GuideModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  if (!isOpen) return null;
  return (
    <ModalFrame
      title="Top-Up Guide (ဝယ်ယူနည်း လမ်းညွှန်)"
      subtitle="Yan Yan Gaming Shop · Step-by-step"
      onClose={onClose}
    >
      <div className="space-y-2.5">
        {TOPUP_GUIDE_STEPS.map((item) => (
          <div
            key={item.step}
            className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl p-3 flex items-start gap-3"
          >
            <span className="font-mono-num text-xs font-extrabold px-2 py-1 rounded-lg bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shrink-0">
              {item.step}
            </span>
            <div>
              <h3 className="text-xs font-bold text-[var(--ink-main)]">{item.title}</h3>
              <p className="mt-0.5 text-[11px] text-[var(--ink-muted)] leading-relaxed">
                {item.desc}
              </p>
            </div>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={onClose}
        className="w-full h-10 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold cursor-pointer"
      >
        နားလည်ပါပြီ (Got it)
      </button>
    </ModalFrame>
  );
}

export function SupportModal({
  isOpen,
  shopSettings,
  onClose,
  onNotify,
}: {
  isOpen: boolean;
  shopSettings?: ShopSettings;
  onClose: () => void;
  onNotify: (msg: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
}) {
  if (!isOpen) return null;

  const support = resolveSupportContact(shopSettings);
  const enabledExtraChannels = (support.extraChannels || []).filter(
    (ch) => ch.enabled !== false,
  );

  const copyValue = async (val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      onNotify(`${val} ကို Copy ကူးပြီးပါပြီ။`, 'success');
    } catch {
      onNotify(val, 'info');
    }
  };

  return (
    <ModalFrame
      title="Customer Support (ဆက်သွယ်ရန်)"
      subtitle={support.hours}
      onClose={onClose}
    >
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl p-3.5 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] flex items-center justify-center shrink-0">
          <Headphones className="w-5 h-5" />
        </div>
        <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
          Order သို့မဟုတ် Recharge နှင့်ပတ်သက်၍ အကူအညီလိုအပ်ပါက အောက်ပါ Channel များမှ
          တိုက်ရိုက်ဆက်သွယ်မေးမြန်းနိုင်ပါသည်။
        </p>
      </div>

      <div className="space-y-2">
        {support.phoneEnabled !== false && (
          <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl p-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Phone className="w-4 h-4 text-[var(--theme-accent-text)] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--ink-main)]">Phone</div>
                <div className="font-mono-num text-xs text-[var(--ink-muted)] truncate">
                  {support.phone}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => copyValue(support.phone)}
                className="px-3 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--ink-main)] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3 text-[var(--theme-accent-text)]" />
                <span>Copy</span>
              </button>
              <a
                href={buildTelHref(support.phone)}
                className="px-3 py-1.5 rounded-lg bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-[11px] font-bold"
              >
                Call
              </a>
            </div>
          </div>
        )}

        {support.viberEnabled !== false && (
          <a
            href={buildViberHref(support.viber)}
            target={support.viber.startsWith('http') ? '_blank' : undefined}
            rel={support.viber.startsWith('http') ? 'noopener noreferrer' : undefined}
            className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl p-3 flex items-center justify-between hover:bg-[var(--bg-subtle)]"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <MessageCircle className="w-4 h-4 text-purple-700 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--ink-main)]">Viber</div>
                <div className="font-mono-num text-xs text-[var(--ink-muted)] truncate">
                  {support.viber}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--ink-soft)] shrink-0" />
          </a>
        )}

        {support.facebookEnabled !== false && (
          <a
            href={support.facebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl p-3 flex items-center justify-between hover:bg-[var(--bg-subtle)]"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-4 h-4 rounded bg-blue-600 text-white text-[10px] font-extrabold flex items-center justify-center shrink-0">
                f
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--ink-main)]">Facebook</div>
                <div className="text-xs text-[var(--ink-muted)] truncate">
                  {support.facebookLabel}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--ink-soft)] shrink-0" />
          </a>
        )}

        {enabledExtraChannels.map((ch) => {
          const safeHref = resolveChannelHref(ch);
          const isTg = isTelegramChannel(ch);
          if (safeHref) {
            return (
              <a
                key={ch.id}
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="relative z-10 pointer-events-auto cursor-pointer bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl p-3 flex items-center justify-between hover:bg-[var(--bg-subtle)] transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-5 h-5 rounded text-[10px] font-extrabold flex items-center justify-center shrink-0 ${
                      isTg
                        ? 'bg-[#229ED9]/15 text-[#229ED9]'
                        : 'bg-emerald-50 text-[#15803d]'
                    }`}
                  >
                    {isTg ? 'TG' : (ch.label || 'SP').slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--ink-main)] truncate">
                      {ch.label}
                    </div>
                    <div className="text-xs text-[var(--ink-muted)] truncate">{ch.value}</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[var(--ink-soft)] shrink-0" />
              </a>
            );
          }
          return (
            <div
              key={ch.id}
              className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl p-3 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--ink-main)] truncate">
                  {ch.label}
                </div>
                <div className="text-xs text-[var(--ink-muted)] truncate">{ch.value}</div>
              </div>
              <button
                type="button"
                onClick={() => copyValue(ch.value)}
                className="px-3 py-1.5 rounded-lg bg-[var(--bg-pill)] text-[var(--bg-pill-ink)] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Copy className="w-3 h-3" />
                <span>Copy</span>
              </button>
            </div>
          );
        })}
      </div>
    </ModalFrame>
  );
}

export function NewsEventsModal({
  isOpen,
  games,
  newsEvents,
  onClose,
  onSelectGame,
}: {
  isOpen: boolean;
  games: GameItem[];
  newsEvents?: NewsEventItem[];
  onClose: () => void;
  onSelectGame: (game: GameItem) => void;
}) {
  if (!isOpen) return null;
  const resolvedEvents = resolveNewsEvents(newsEvents);
  const activeGames = (Array.isArray(games) ? games : []).filter(
    (g) => g && g.enabled !== false && !g.isNewsCard,
  );

  return (
    <ModalFrame
      title="Game News & Events"
      subtitle="Latest game promos & recharge updates"
      onClose={onClose}
    >
      {resolvedEvents.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl p-6 text-center space-y-1.5">
          <Newspaper className="w-6 h-6 text-[var(--theme-accent-text)] mx-auto" />
          <p className="text-xs font-bold text-[var(--ink-main)]">
            လက်ရှိတွင် News &amp; Event Update အသစ်မရှိသေးပါ။
          </p>
          <p className="text-[11px] text-[var(--ink-muted)]">
            Event အသစ်များ ထည့်သွင်းပြီးပါက ဤနေရာတွင် ချက်ချင်းမြင်တွေ့ရပါမည်။
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {resolvedEvents.map((ev) => {
            const matchedGame =
              ev.targetGameId === 'none'
                ? undefined
                : (ev.targetGameId
                    ? activeGames.find((g) => g.id === ev.targetGameId)
                    : undefined) ||
                  activeGames.find(
                    (g) =>
                      (g.title || '').toLowerCase() ===
                      (ev.gameName || '').trim().toLowerCase(),
                  );

            const dateMeta = [ev.dateRange, ev.highlight]
              .map((part) => (part || '').trim())
              .filter(Boolean)
              .join(' · ');

            return (
              <div
                key={ev.id}
                className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
                  <span className="inline-flex items-center gap-1 font-bold text-[var(--theme-accent-text)] truncate">
                    <Newspaper className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{ev.gameName}</span>
                  </span>
                  {dateMeta && <span className="shrink-0 text-right">{dateMeta}</span>}
                </div>
                <h3 className="text-xs font-bold text-[var(--ink-main)]">{ev.title}</h3>
                {ev.summary && (
                  <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
                    {ev.summary}
                  </p>
                )}
                {matchedGame && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectGame(matchedGame);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--theme-accent-text)] hover:underline cursor-pointer"
                  >
                    <span>
                      {ev.ctaLabel?.trim() || `Go to ${matchedGame.shortTitle} Top-Up`}
                    </span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </ModalFrame>
  );
}

export function PaymentGuideModal({
  account,
  onClose,
}: {
  account: PaymentAccount | null;
  onClose: () => void;
}) {
  if (!account) return null;
  return (
    <ModalFrame
      title={`${account.provider} Transfer Guide`}
      subtitle={`${account.accountNumber} · ${account.accountName}`}
      onClose={onClose}
    >
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl p-3 space-y-2">
        <div className="flex items-center gap-2.5 text-xs font-bold text-[var(--ink-main)]">
          {account.logoUrl ? (
            <div className="w-8 h-8 rounded-lg border border-[var(--border-soft)] bg-white p-0.5 flex items-center justify-center overflow-hidden shrink-0">
              <img
                src={account.logoUrl}
                alt={`${account.provider} logo`}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                className="w-full h-full object-contain rounded-md"
              />
            </div>
          ) : (
            <BookOpen className="w-4 h-4 text-[var(--theme-accent-text)] shrink-0" />
          )}
          <span>ငွေလွှဲပြုလုပ်ပုံ အဆင့်ဆင့်</span>
        </div>
        <ol className="space-y-2 text-xs text-[var(--ink-muted)] list-decimal list-inside">
          {((Array.isArray(account.guideSteps) && account.guideSteps.length > 0)
            ? account.guideSteps
            : [
                `${account.provider} မှ ${account.accountNumber} (${account.accountName}) သို့ ငွေလွှဲပေးပြီး ငွေလွှဲပြေစာ Screenshot တင်ပေးပါ။`,
              ]
          ).map((step, i) => (
            <li key={i} className="leading-relaxed">
              {step}
            </li>
          ))}
        </ol>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="w-full h-10 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold cursor-pointer"
      >
        ပိတ်မည်
      </button>
    </ModalFrame>
  );
}
