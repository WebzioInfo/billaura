import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IconBuilding as Building2, IconUsers as Users, IconFileText as FileText, IconAdjustments as Sliders, IconPalette as Palette, IconTrendingUp as TrendingUp, IconShoppingBag as ShoppingBag, IconPackage as Package, IconBuildingBank as Landmark, IconBriefcase as Briefcase, IconBolt as Zap, IconDatabase as Database, IconSearch as Search, IconX as X, IconArrowLeft as ArrowLeft, IconChevronDown as ChevronDown, IconChevronRight as ChevronRight, IconMenu2 as Menu } from '@tabler/icons-react';
import { SETTINGS_REGISTRY, SettingsCategoryCard, SettingsLinkItem } from './settingsRegistry';
import { useSessionStore } from '../auth/stores/sessionStore';

const ICON_MAP: Record<SettingsCategoryCard['iconName'], React.FC<{ className?: string }>> = {
  building: Building2,
  users: Users,
  tax: FileText,
  sliders: Sliders,
  palette: Palette,
  trending: TrendingUp,
  shopping: ShoppingBag,
  package: Package,
  landmark: Landmark,
  briefcase: Briefcase,
  zap: Zap,
  database: Database,
};

// Keep the two home shortcuts, but select a single shared entry in the sidebar.
const contactRoute = '/settings?tab=contacts';
const sidebarCards: SettingsCategoryCard[] = [
  {
    id: 'general-contacts', title: 'General', section: 'modules', iconName: 'users',
    headerBg: '#EFF6FF', headerText: '#1D4ED8',
    items: [{ id: 'contacts', label: 'Customers and Vendors', route: contactRoute, keywords: ['contacts'] }],
  },
  ...SETTINGS_REGISTRY.map(card => ({
    ...card, items: card.items.filter(item => item.route !== contactRoute),
  })),
];

interface SettingsWorkspaceProps {
  activeTab: string | null;
  children?: React.ReactNode;
}

export const SettingsWorkspace: React.FC<SettingsWorkspaceProps> = ({ activeTab, children }) => {
  const navigate = useNavigate();
  const { user } = useSessionStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  const orgName = (user as any)?.companyName || (user as any)?.company?.name || 'Organization';

  // Auto-expand the category containing the active tab
  const recordKey = activeTab ?? null;
  const [previousRecord, setPreviousRecord] = useState<unknown>(undefined);
  if (previousRecord !== recordKey) {
    setPreviousRecord(recordKey);

    const match = sidebarCards.find((card) =>
      card.items.some((item) => item.route === `/settings?tab=${activeTab}`),
    );
    if (match && activeTab) {
      setExpandedCategories((prev) => ({ ...prev, [match.id]: true }));
    }
  }

  const toggleCategory = (id: string) => {
    setExpandedCategories((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Press '/' to focus search, 'Escape' to close dropdown
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === '/' && !isTyping) {
        e.preventDefault();
        searchInputRef.current?.focus();
        setIsSearchOpen(true);
      } else if (e.key === 'Escape') {
        setIsSearchOpen(false);
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close search dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ category: string; item: SettingsLinkItem }> = [];
    for (const card of SETTINGS_REGISTRY) {
      for (const item of card.items) {
        const matchLabel = item.label.toLowerCase().includes(q) || (item.route === contactRoute && 'customers and vendors'.includes(q));
        const matchKeywords = item.keywords.some((k) => k.toLowerCase().includes(q));
        const matchCategory = card.title.toLowerCase().includes(q);
        if (matchLabel || matchKeywords || matchCategory) {
          if (item.route === contactRoute) {
            if (!results.some(result => result.item.route === contactRoute)) {
              results.push({ category: 'General', item: sidebarCards[0].items[0] });
            }
          } else {
            results.push({ category: card.title, item });
          }
        }
      }
    }
    return results.slice(0, 12);
  }, [searchQuery]);

  const handleCloseSettings = () => {
    navigate('/dashboard');
  };

  const renderCategoryCard = (card: SettingsCategoryCard) => {
    const Icon = ICON_MAP[card.iconName];
    return (
      <div
        key={card.id}
        className="bg-white border border-[#E9EAF5] rounded-[12px] overflow-hidden shadow-[0_2px_10px_rgba(23,26,36,0.04)]"
      >
        <div
          className="px-4 py-2.5 flex items-center gap-2 border-b border-[#E9EAF5]"
          style={{ backgroundColor: card.headerBg, color: card.headerText }}
        >
          <Icon className="w-4 h-4 shrink-0" />
          <span className="text-[13px] font-medium tracking-[-0.01em]">{card.title}</span>
        </div>
        <div className="py-1.5">
          {card.items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.route)}
              className="w-full text-left px-4 py-2 text-[13px] text-[#21263C] hover:bg-[#F2F5FE] hover:text-[#1567E8] transition-colors cursor-pointer block"
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
    );
  };

  const orgColumns = [1, 2, 3, 4].map((col) =>
    SETTINGS_REGISTRY.filter((c) => c.section === 'organization' && c.column === col),
  );
  const moduleCards = SETTINGS_REGISTRY.filter((c) => c.section === 'modules');
  const hrCards = SETTINGS_REGISTRY.filter((c) => c.section === 'hr');
  const automationCards = SETTINGS_REGISTRY.filter((c) => c.section === 'automation');

  return (
    <div
      className="h-dvh overflow-hidden bg-[#F7F7FB] text-[#222536] flex flex-col"
      style={
        {
          colorScheme: 'light',
          '--background': '#ffffff',
          '--surface': '#ffffff',
          '--card': '#ffffff',
          '--card-foreground': '#222536',
          '--foreground': '#222536',
          '--text-primary': '#222536',
          '--text-secondary': '#4B5563',
          '--muted-foreground': '#64697D',
          '--border': '#E9EAF5',
          '--primary': '#1D60D0',
          '--primary-foreground': '#ffffff',
          '--accent': '#1D60D0',
          '--color-background': 'var(--background)',
          '--color-card': 'var(--card)',
          '--color-card-foreground': 'var(--card-foreground)',
          '--color-surface': 'var(--surface)',
          '--color-foreground': 'var(--foreground)',
          '--color-muted-foreground': '#526078',
          '--color-border': 'var(--border)',
          '--color-primary': 'var(--primary)',
          '--color-primary-foreground': '#fff',
          '--color-accent': 'var(--accent)',
          '--color-accent-foreground': '#fff',
          '--color-input': '#CBD5E1',
          '--color-muted': '#F5F7FC',
        } as React.CSSProperties
      }
    >
      {/* Sticky Full-Screen Settings Header */}
      <header className="sticky top-0 z-40 h-[64px] shrink-0 bg-white border-b border-[#E9EAF5] px-4 md:px-8 flex items-center justify-between gap-4">
        {/* Left: Brand + Back to All Settings + Org Name */}
        <div className="flex items-center gap-3 min-w-0">
          {activeTab && (
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen((v) => !v)}
              className="lg:hidden p-1.5 rounded-[5px] hover:bg-[#F5F5F5] text-[#21263C] cursor-pointer"
              aria-label="Toggle settings navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}
          <div
            onClick={() => navigate('/settings')}
            className="flex items-center gap-2 cursor-pointer shrink-0"
          >
            <div className="w-8 h-8 rounded-[6px] bg-[#408DFB] text-white flex items-center justify-center font-semibold text-[14px]">
              BZ
            </div>
          </div>
          <div className="h-6 w-[1px] bg-[#E9EAF5] shrink-0" />
          {activeTab && (
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="p-1.5 rounded-[5px] hover:bg-[#F2F5FE] text-[#21263C] hover:text-[#1567E8] cursor-pointer shrink-0"
              title="Back to All Settings"
              aria-label="Back to All Settings"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0">
            <div
              onClick={() => navigate('/settings')}
              className="text-[15px] font-medium text-[#222536] leading-tight cursor-pointer hover:text-[#1567E8]"
            >
              All Settings
            </div>
            <div className="text-[11px] font-medium text-[#64697D] uppercase tracking-[0.03em] truncate">
              {orgName}
            </div>
          </div>
        </div>

        {/* Center: Global Settings Search */}
        <div ref={searchContainerRef} className="relative flex-1 max-w-[420px]">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[#64697D] absolute left-3 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onFocus={() => setIsSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setIsSearchOpen(true);
              }}
              placeholder="Search settings ( / )"
              className="w-full h-[36px] pl-9 pr-8 text-[13px] bg-white border border-[#DDDDDD] rounded-[6px] text-[#21263C] placeholder-[#64697D] focus:outline-none focus:border-[#408DFB] focus:ring-2 focus:ring-[#408DFB]/15 transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 text-[#64697D] hover:text-[#222536] cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {isSearchOpen && searchQuery.trim() && (
            <div className="absolute left-0 right-0 mt-1.5 bg-white border border-[#E9EAF5] rounded-[8px] shadow-lg py-1.5 max-h-[360px] overflow-y-auto z-50">
              {searchResults.length === 0 ? (
                <div className="px-4 py-3 text-[13px] text-[#64697D]">
                  No settings found for "{searchQuery}"
                </div>
              ) : (
                searchResults.map(({ category, item }) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setIsSearchOpen(false);
                      setSearchQuery('');
                      navigate(item.route);
                    }}
                    className="w-full text-left px-4 py-2 hover:bg-[#F2F5FE] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="text-[13px] font-medium text-[#21263C]">{item.label}</span>
                    <span className="text-[11px] text-[#64697D]">{category}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Right: Close Settings */}
        <button
          type="button"
          onClick={handleCloseSettings}
          className="h-[33px] px-3 bg-[#F5F5F5] hover:bg-[#EAEAEA] border border-[#DDDDDD] rounded-[5px] text-[13px] font-medium text-[#21263C] flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
        >
          <span className="hidden sm:inline">Close Settings</span>
          <X className="w-3.5 h-3.5 text-[#D1141C]" />
        </button>
      </header>

      {/* Main Content */}
      {activeTab ? (
        <div className="flex-1 flex min-h-0 bg-white">
          {/* Categorized Left Settings Sidebar */}
          <aside
            className={`${
              isMobileSidebarOpen ? 'fixed inset-y-0 left-0 top-[64px] z-30 block' : 'hidden'
            } lg:block w-[220px] shrink-0 bg-white border-r border-[#E9EAF5] overflow-y-auto py-4 px-2.5`}
          >
            {(
              [
                { key: 'organization', label: 'ORGANIZATION SETTINGS' },
                { key: 'modules', label: 'MODULE SETTINGS' },
                { key: 'hr', label: 'HR & PAYROLL' },
                { key: 'automation', label: 'EXTENSIONS & DATA' },
              ] as const
            ).map((sec) => {
              const secCards = sidebarCards.filter((c) => c.section === sec.key);
              if (secCards.length === 0) return null;
              return (
                <div key={sec.key} className="mb-4">
                  <div className="px-2.5 mb-1.5 text-[11px] font-medium text-[#64697D] uppercase tracking-[0.04em]">
                    {sec.label}
                  </div>
                  <div className="space-y-0.5">
                    {secCards.map((card) => {
                      const hasActiveChild = card.items.some((i) => i.route === `/settings?tab=${activeTab}`);
                      const isExpanded = expandedCategories[card.id] ?? hasActiveChild;
                      return (
                        <div key={card.id}>
                          <button
                            type="button"
                            onClick={() => toggleCategory(card.id)}
                            className={`w-full h-[34px] px-2.5 rounded-[6px] flex items-center justify-between text-[13px] cursor-pointer transition-colors ${
                              isExpanded
                                ? 'bg-[#F7F7FE] text-[#222536] font-medium'
                                : 'text-[#181C2E] hover:bg-[#F2F5FE]'
                            }`}
                          >
                            <span className="truncate">{card.title}</span>
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5 text-[#64697D] shrink-0" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-[#64697D] shrink-0" />
                            )}
                          </button>
                          {isExpanded && (
                            <div className="mt-0.5 ml-2 pl-2 border-l border-[#E9EAF5] space-y-0.5">
                              {card.items.map((item) => {
                                const isActive = item.route === `/settings?tab=${activeTab}`;
                                return (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => {
                                      setIsMobileSidebarOpen(false);
                                      navigate(item.route);
                                    }}
                                    className={`w-full text-left px-2.5 py-1.5 rounded-[6px] text-[13px] cursor-pointer transition-colors block truncate ${
                                      isActive
                                        ? 'bg-[#EAF2FF] text-[#144DAA] font-semibold'
                                        : 'text-[#21263C] hover:bg-[#F2F5FE] hover:text-[#1567E8]'
                                    }`}
                                  >
                                    {item.label}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </aside>

          {/* Main Subpage Content Area */}
          <main key={activeTab} className="flex-1 min-w-0 bg-white overflow-y-auto p-4 md:p-6 [&_thead]:bg-slate-50 [&_thead_th]:bg-slate-50 [&_thead_th]:text-slate-700 [&_thead_th]:border-b [&_thead_th]:border-slate-200">
            {children}
          </main>
        </div>
      ) : (
        <main className="flex-1 min-h-0 overflow-y-auto w-full max-w-[1320px] mx-auto px-4 md:px-8 py-6 space-y-6">
          {/* 1. Organization Settings */}
          <section className="bg-white border border-[#E9EAF5] rounded-[12px] shadow-[0_2px_10px_rgba(23,26,36,0.04)] p-5 md:p-6">
            <h2 className="text-[16px] font-medium text-[#222536] mb-4">
              Organization Settings
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-start">
              {orgColumns.map((colCards, idx) => (
                <div key={idx} className="space-y-4">
                  {colCards.map(renderCategoryCard)}
                </div>
              ))}
            </div>
          </section>

          {/* 2. Module Settings */}
          <section className="bg-white border border-[#E9EAF5] rounded-[12px] shadow-[0_2px_10px_rgba(23,26,36,0.04)] p-5 md:p-6">
            <h2 className="text-[16px] font-medium text-[#222536] mb-4">
              Module Settings
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-start">
              {moduleCards.map(renderCategoryCard)}
            </div>
          </section>

          {/* 3. HR, Automation & Data Administration */}
          <section className="bg-white border border-[#E9EAF5] rounded-[12px] shadow-[0_2px_10px_rgba(23,26,36,0.04)] p-5 md:p-6">
            <h2 className="text-[16px] font-medium text-[#222536] mb-4">
              HR, Integrations & Data Administration
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-start">
              {[...hrCards, ...automationCards].map(renderCategoryCard)}
            </div>
          </section>
        </main>
      )}
    </div>
  );
};
