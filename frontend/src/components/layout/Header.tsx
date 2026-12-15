import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Database, Menu } from 'lucide-react';
import { apiFetch } from '../../api/client';

const PAGE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/agents': 'Agents',
  '/workflows': 'Workflows',
  '/test-cases': 'Test cases',
  '/test-runs': 'New run',
  '/results': 'Results',
  '/evaluations': 'Evaluations',
  '/state-leakage': 'State leakage',
  '/settings': 'Settings',
};

function pageTitle(pathname: string): string {
  if (pathname.startsWith('/workflows/')) return 'Workflow detail';
  if (/^\/test-runs\/\d+/.test(pathname)) return 'Run detail';
  return PAGE_TITLES[pathname] ?? '';
}

interface HeaderProps {
  onOpenNav: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onOpenNav }) => {
  const location = useLocation();
  const [backendStatus, setBackendStatus] = useState<'online' | 'offline' | 'checking'>('checking');

  useEffect(() => {
    let isMounted = true;
    const checkHealth = async () => {
      try {
        await apiFetch<{ status: string }>('/health');
        if (isMounted) setBackendStatus('online');
      } catch {
        if (isMounted) setBackendStatus('offline');
      }
    };
    checkHealth();
    const interval = setInterval(checkHealth, 30000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  return (
    <header className="h-14 sm:h-16 border-b border-slate-800/80 bg-slate-900/60 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-20">
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onOpenNav}
          aria-label="Open menu"
          className="md:hidden p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-slate-800"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="text-sm font-medium text-slate-300 truncate">{pageTitle(location.pathname)}</div>
      </div>

      <div className="flex items-center gap-3 sm:gap-4">
        <div
          className={`flex items-center gap-2 px-2.5 py-1 rounded-full text-xs border ${
            backendStatus === 'online'
              ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
              : backendStatus === 'offline'
              ? 'bg-rose-500/10 text-rose-300 border-rose-500/20'
              : 'bg-slate-800 text-slate-400 border-slate-700'
          }`}
          title="Backend health check, refreshed every 30 seconds"
        >
          <Database className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Backend</span>
          <span className="font-semibold capitalize flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full ${
                backendStatus === 'online'
                  ? 'bg-emerald-400'
                  : backendStatus === 'offline'
                  ? 'bg-rose-400'
                  : 'bg-slate-400'
              }`}
            />
            {backendStatus}
          </span>
        </div>
      </div>
    </header>
  );
};
