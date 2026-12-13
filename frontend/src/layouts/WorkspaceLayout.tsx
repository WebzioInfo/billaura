import { useDraftValue } from '@/shared/hooks/useDraftValue';
import React, { useState, useEffect, Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useIsFetching } from '@tanstack/react-query';
import { AppSidebar, SIDEBAR_NAVIGATION } from '@/shared/components/layout/AppSidebar';
import { AppHeader } from '@/shared/components/layout/AppHeader';
import { WorkspaceTabs } from '@/shared/components/workspace/WorkspaceTabs';
import { TopProgressBar, PageLoader } from '@/shared/components/ui';
import { CommandPalette } from '@/shared/components/workspace/CommandPalette';
import { useWorkspaceStore } from '@/shared/stores/workspaceStore';
import { useGlobalShortcuts } from '@/shared/hooks/useGlobalShortcuts';

export function WorkspaceLayout() {
  const hasTabs = useWorkspaceStore(state => state.tabs.length > 0);
  const location = useLocation();
  useGlobalShortcuts();

  const [finishedRoute, setFinishedRoute] = React.useState(location.key);
  const isNavigating = finishedRoute !== location.key;
  const isFetching = useIsFetching();

  // Persistent sidebar collapse state (default for first-time user: expanded)
  const [isCollapsed, setIsCollapsed] = useState(() => {
    return (
      localStorage.getItem('sidebar-collapsed') === 'true' ||
      localStorage.getItem('billaura_sidebar_collapsed') === 'true'
    );
  });
  const [isMobileOpen, setIsMobileOpen] = useDraftValue(false, location.pathname);

  const toggleSidebarCollapse = () => {
    setIsCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('sidebar-collapsed', String(next));
      localStorage.setItem('billaura_sidebar_collapsed', String(next));
      return next;
    });
  };

  // Close mobile sidebar on route change


  // Trigger top progress animation on route transition
  useEffect(() => {

    const timer = setTimeout(() => {
      setFinishedRoute(location.key);
    }, 180);
    return () => clearTimeout(timer);
  }, [location.key]);

  // Keep tabs list in sync when the browser URL pathname or search changes directly (clicks, page loads)
  useEffect(() => {
    // Skip sync for non-workspace paths
    if (
      location.pathname.startsWith('/auth') || 
      location.pathname.startsWith('/platform') || 
      location.pathname === '/' || 
      location.pathname === '/unauthorized'
    ) {
      return;
    }

    const currentFullPath = location.pathname + location.search;
    const baseRoute = location.pathname;

    const state = useWorkspaceStore.getState();

    // Normalize route to avoid leading/trailing slash mismatches and duplicate tabs
    const normalizedBase = baseRoute.replace(/^\/app/, '').replace(/^\/+/, '') || 'dashboard';

    // Match existing tab by stable base route or id
    const existingTab = state.tabs.find(t => {
      const tabBase = t.path.split('?')[0].replace(/^\/app/, '').replace(/^\/+/, '') || 'dashboard';
      const cleanId = t.id.replace(/^\/+/, '') || 'dashboard';
      return cleanId === normalizedBase || tabBase === normalizedBase;
    });

    if (existingTab) {
      if (existingTab.id !== state.activeTabId) {
        state.setActiveTab(existingTab.id);
      }
      if (existingTab.path !== currentFullPath) {
        state.updateTabPath(existingTab.id, currentFullPath);
      }
    } else {
      // Auto-register a new tab for direct navigation/link clicks
      const segments = location.pathname.split('/').filter(Boolean);
      let title = 'Document';
      
      // Match against sidebar navigation first
      let matchedSidebarLabel: string | undefined;
      for (const group of SIDEBAR_NAVIGATION) {
        if (group.path === baseRoute) {
          matchedSidebarLabel = group.label;
          break;
        }
        const item = group.items?.find(i => i.path === baseRoute);
        if (item) {
          matchedSidebarLabel = item.label;
          break;
        }
      }

      if (matchedSidebarLabel) {
        title = matchedSidebarLabel;
      } else if (location.pathname === '/invoices/new') {
        title = 'New Invoice';
      } else if (location.pathname === '/other-income') {
        const params = new URLSearchParams(location.search);
        const typeParam = params.get('type');
        title = typeParam || 'Other Income';
      } else if (location.pathname.startsWith('/accounting/ledger') && !segments[2]) {
        title = 'Search Ledger';
      } else if (segments.length > 0) {
        const lastSegment = segments[segments.length - 1];
        // Intercept database IDs (e.g., CUIDs starting with 'c' or standard UUIDs or long mongo IDs)
        const isDatabaseId = /^c[a-z0-9]{24}$/i.test(lastSegment) || 
                             /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(lastSegment) ||
                             /^[0-9a-f]{24}$/i.test(lastSegment);

        if (isDatabaseId) {
          const parentSegment = segments.length > 1 ? segments[segments.length - 2] : '';
          if (parentSegment) {
            let entityName = parentSegment.replace(/-/g, ' ');
            if (entityName.endsWith('s')) entityName = entityName.slice(0, -1);
            title = (entityName.charAt(0).toUpperCase() + entityName.slice(1)) + ' Details';
          } else {
            title = 'Loading Details...';
          }
        } else {
          title = lastSegment.replace(/-/g, ' ');
          title = title.charAt(0).toUpperCase() + title.slice(1);
        }
      }

      state.openTab({
        id: normalizedBase,
        title,
        path: currentFullPath,
      });
    }
  }, [location.pathname, location.search]);

  return (
    <div className="flex flex-col h-[100dvh] w-full bg-white overflow-hidden font-sans text-[#2B2F36]">
      {/* 1. Global Full-Width Top Bar (Dark Navy, 48px) */}
      <AppHeader
        onMobileMenuToggle={() => setIsMobileOpen(true)}
      />

      <TopProgressBar isAnimating={isNavigating || isFetching > 0} />

      {/* 2. Workspace Viewport (Sidebar on Left + Content on Right) */}
      <div className="flex-1 flex w-full min-h-0 overflow-hidden">
        {/* Left Persistent & Responsive Modern Sidebar */}
        <AppSidebar
          isCollapsed={isCollapsed}
          onToggleCollapse={toggleSidebarCollapse}
          isMobileOpen={isMobileOpen}
          onMobileClose={() => setIsMobileOpen(false)}
        />

        {/* Right Main Content Viewport */}
        <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden bg-white">
          {/* Workspace Open Tabs (if enabled - hidden to match Zoho UX with global flag) */}
          {(() => {
            const SHOW_RECENT_TABS = false;
            return SHOW_RECENT_TABS && hasTabs && (
              <div className="bg-[#F8F9FB] border-b border-[#E5E7EB] px-3 flex items-center overflow-x-auto shrink-0 select-none h-8">
                <WorkspaceTabs />
              </div>
            );
          })()}

          {/* Main Content Area - Page itself never scrolls; inner table/form body scrolls */}
          <main className="flex-1 min-h-0 overflow-hidden relative bg-white flex flex-col">
            <Suspense
              fallback={
                <div className="flex-1 min-h-[400px] flex items-center justify-center p-8">
                  <PageLoader
                    title="Loading View..."
                    description="Preparing workspace view..."
                  />
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </main>
        </div>
      </div>

      {/* Global Command Palette Trigger */}
      <CommandPalette />
    </div>
  );
}