import React, { useEffect, useState } from 'react';
import { Home, Menu } from 'lucide-react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { useLayoutStore } from '../../stores/useLayoutStore';

export const AppLayout: React.FC = () => {
  const location = useLocation();
  const { isImmersive, setImmersive } = useLayoutStore();
  const [navOpen, setNavOpen] = useState(false);

  // Close the phone drawer after every navigation.
  useEffect(() => { setNavOpen(false); }, [location.pathname]);

  const isStudio =
    location.pathname.includes('/design') ||
    location.pathname.includes('/customize') ||
    location.pathname.includes('/pricing');

  useEffect(() => {
    if (!location.pathname.includes('/design')) setImmersive(false);
  }, [location.pathname, setImmersive]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isImmersive) setImmersive(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isImmersive, setImmersive]);

  if (isImmersive && isStudio) {
    return (
      <div className="min-h-screen bg-slate-900 text-white">
        <div className="fixed top-3 left-3 z-40">
          <button
            type="button"
            onClick={() => setImmersive(false)}
            className="btn-outline !py-1.5 text-xs bg-slate-800 text-white border-slate-700 hover:bg-slate-700"
          >
            Exit Present (Esc)
          </button>
        </div>
        <div className="p-2 md:p-3 min-h-screen">
          <Outlet />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F6FA] flex">
      <Sidebar open={navOpen} onClose={() => setNavOpen(false)} />
      <main className="flex-1 lg:ml-[220px] min-w-0 flex flex-col min-h-screen">
        {/* Phone/tablet top bar */}
        <header className="lg:hidden sticky top-0 z-20 flex items-center gap-3 h-14 px-3 bg-sidebar text-white border-b border-slate-800/60 pt-[env(safe-area-inset-top)] box-content">
          <button type="button" onClick={() => setNavOpen(true)} aria-label="Open menu" className="w-11 h-11 -ml-1 flex items-center justify-center rounded-xl active:bg-white/10">
            <Menu className="w-5 h-5" />
          </button>
          <div className="w-7 h-7 rounded-lg bg-primary flex items-center justify-center"><Home className="w-4 h-4" /></div>
          <span className="text-xs font-black tracking-wider uppercase">SmartSpace</span>
        </header>
        <div
          className={
            isStudio
              ? 'flex-1 p-3 sm:p-4 md:p-6 w-full'
              : 'flex-1 p-3 sm:p-5 lg:p-8 max-w-[1600px] w-full mx-auto'
          }
        >
          <Outlet />
        </div>
      </main>
    </div>
  );
};
