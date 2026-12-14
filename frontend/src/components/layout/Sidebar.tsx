import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Bot,
  GitFork,
  FileCode,
  PlaySquare,
  BarChart3,
  FlaskConical,
  ShieldAlert,
  Settings,
  X,
} from 'lucide-react';
import { Brand } from '../ui/Brand';

interface NavItem {
  name: string;
  path: string;
  icon: React.ElementType;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: 'OVERVIEW',
    items: [
      { name: 'Dashboard', path: '/', icon: LayoutDashboard },
      { name: 'Test Runs', path: '/test-runs', icon: PlaySquare },
    ],
  },
  {
    title: 'TESTING',
    items: [
      { name: 'Agents', path: '/agents', icon: Bot },
      { name: 'Workflows', path: '/workflows', icon: GitFork },
      { name: 'Test Cases', path: '/test-cases', icon: FileCode },
      { name: 'Results', path: '/results', icon: BarChart3 },
    ],
  },
  {
    title: 'ANALYSIS',
    items: [
      { name: 'Evaluations', path: '/evaluations', icon: FlaskConical },
      { name: 'State Leakage', path: '/state-leakage', icon: ShieldAlert },
    ],
  },
  {
    title: 'SYSTEM',
    items: [
      { name: 'Settings', path: '/settings', icon: Settings },
    ],
  },
];

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ open, onClose }) => {
  return (
    <>
      {open && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-30 bg-slate-950/70 backdrop-blur-sm md:hidden"
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed md:sticky top-0 z-40 h-screen w-64 bg-slate-900/95 md:bg-slate-900/90 border-r border-slate-800/80 flex flex-col shrink-0 select-none transition-transform duration-200 ${
          open ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
      {/* Brand Header */}
      <div className="p-5 border-b border-slate-800/80 flex items-center justify-between gap-3">
        <Brand />
        <button
          onClick={onClose}
          aria-label="Close menu"
          className="md:hidden p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {NAV_SECTIONS.map((section) => (
          <div key={section.title}>
            <div className="px-3 mb-2 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
              {section.title}
            </div>
            <nav className="space-y-1">
              {section.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    onClick={onClose}
                    end={item.path === '/'}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
                        isActive
                          ? 'bg-slate-800 text-white font-medium'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.name}</span>
                  </NavLink>
                );
              })}
            </nav>
          </div>
        ))}
      </div>
      </aside>
    </>
  );
};
