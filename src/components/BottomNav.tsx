import { ClipboardList, Gamepad2, Gift, Home, User, WalletCards } from 'lucide-react';
import type { NavTab } from '../types/store';

interface BottomNavProps {
  activeTab: NavTab;
  unreadCount: number;
  onSelectTab: (tab: NavTab) => void;
}

export function BottomNav({ activeTab, unreadCount, onSelectTab }: BottomNavProps) {
  const tabs: { id: NavTab; label: string; icon: typeof Home }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'orders', label: 'Orders', icon: ClipboardList },
    { id: 'recharge', label: 'Recharge', icon: WalletCards },
    { id: 'games', label: 'Games', icon: Gamepad2 },
    { id: 'invite', label: 'Invite', icon: Gift },
    { id: 'account', label: 'Account', icon: User },
  ];

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-nav-glass)] backdrop-blur-md border-t border-[var(--border-soft)] shadow-[0_-4px_20px_rgba(0,0,0,0.22)] pb-safe"
    >
      <div className="max-w-[430px] mx-auto grid grid-cols-6 items-center h-[56px]">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                isActive
                  ? 'text-[var(--theme-accent-text)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
              }`}
            >
              <div className="relative flex items-center justify-center">
                <Icon
                  className={`w-[20px] h-[20px] transition-transform duration-150 ${
                    isActive ? 'stroke-[2.4] scale-105' : 'stroke-[1.9]'
                  }`}
                />
                {tab.id === 'orders' && unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-[9px] font-bold font-mono-num flex items-center justify-center leading-none border border-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </div>
              <span
                className={`text-[10px] tracking-tight whitespace-nowrap ${
                  isActive ? 'font-bold' : 'font-medium'
                }`}
              >
                {tab.label}
              </span>
              {isActive && (
                <span className="absolute top-0 w-7 h-0.5 rounded-full bg-[var(--theme-accent-bg)]" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
