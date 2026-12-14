import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { ToastProvider } from '../ui/Toast';

export const MainLayout: React.FC = () => {
  const [navOpen, setNavOpen] = useState(false);

  return (
    <ToastProvider>
      <div className="flex min-h-screen bg-slate-950 text-slate-100 font-sans">
        <Sidebar open={navOpen} onClose={() => setNavOpen(false)} />
        <div className="flex-1 flex flex-col min-w-0">
          <Header onOpenNav={() => setNavOpen(true)} />
          <main className="flex-1 p-4 sm:p-6 md:p-8 overflow-y-auto max-w-7xl w-full mx-auto">
            <Outlet />
          </main>
        </div>
      </div>
    </ToastProvider>
  );
};
