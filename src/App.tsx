import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CalendarRange,
  Home,
  Settings,
  Users,
  Wallet,
} from 'lucide-react';
import { db, initializeDatabase } from './db/database';
import { OfflineBanner } from './components/OfflineBanner';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ToastProvider } from './components/ui/Toast';
import { HomeView, type AppRoute } from './views/HomeView';
import { ParticipantesView } from './views/ParticipantesView';
import { SesionesView } from './views/SesionesView';
import { SesionFormView } from './views/SesionFormView';
import { SorteoView } from './views/SorteoView';
import { CobrarView } from './views/CobrarView';
import { OperativaView } from './views/OperativaView';
import { AjustesView } from './views/AjustesView';
import { ProtectedQrView } from './views/ProtectedQrView';

type NavKey = 'home' | 'sesiones' | 'cobrar' | 'participantes' | 'ajustes';

const NAV_ITEMS: { key: NavKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'home', label: 'Inicio', icon: Home },
  { key: 'sesiones', label: 'Sesiones', icon: CalendarRange },
  { key: 'cobrar', label: 'Cobros', icon: Wallet },
  { key: 'participantes', label: 'Personas', icon: Users },
  { key: 'ajustes', label: 'Ajustes', icon: Settings },
];

function routeToNavKey(route: AppRoute): NavKey {
  switch (route.view) {
    case 'home':
      return 'home';
    case 'sesiones':
    case 'sesion-form':
    case 'sorteo':
    case 'operativa':
      return 'sesiones';
    case 'cobrar':
      return 'cobrar';
    case 'participantes':
      return 'participantes';
    case 'ajustes':
      return 'ajustes';
  }
}

const BrandMark: React.FC = () => (
  <svg viewBox="0 0 36 36" fill="none" className="h-8 w-8 shrink-0" aria-hidden="true">
    <rect width="36" height="36" rx="9" fill="#0D7A63" />
    <circle
      cx="18"
      cy="18"
      r="10"
      stroke="#FFFFFF"
      strokeWidth="2.4"
      strokeDasharray="13 4.2"
      strokeLinecap="round"
    />
    <circle
      cx="18"
      cy="18"
      r="5.6"
      stroke="#B7F0DF"
      strokeWidth="1.8"
      strokeDasharray="7.5 3"
      strokeLinecap="round"
    />
    <circle cx="18" cy="18" r="2.2" fill="#FFFFFF" />
  </svg>
);

function readQrHashToken(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash;
  if (!hash.startsWith('#qr=')) return null;
  const raw = hash.slice(4);
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

function AppShell() {
  const [ready, setReady] = useState(false);
  const [route, setRoute] = useState<AppRoute>({ view: 'home' });
  const [qrToken, setQrToken] = useState<string | null>(() => readQrHashToken());
  const config = useLiveQuery(() => (ready ? db.configuracion.get('app') : undefined), [ready]);

  useEffect(() => {
    initializeDatabase().then(() => setReady(true));
  }, []);

  useEffect(() => {
    const onHashChange = () => setQrToken(readQrHashToken());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (!config) return;
    document.documentElement.classList.toggle('dark', config.tema === 'dark');
  }, [config]);

  const handleNavigate = (next: AppRoute) => {
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleExitQrView = () => {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    setQrToken(null);
  };

  if (qrToken !== null) {
    if (!ready) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F6F8F7] text-sm text-[#546660] dark:bg-[#0B1210] dark:text-[#98ADA6]">
          Verificando enlace...
        </div>
      );
    }
    return <ProtectedQrView token={qrToken} onExit={handleExitQrView} />;
  }

  const activeNav = routeToNavKey(route);

  const renderView = () => {
    if (!ready) {
      return (
        <div className="flex min-h-[50vh] items-center justify-center text-sm text-[#546660] dark:text-[#98ADA6]">
          Iniciando base de datos local...
        </div>
      );
    }

    switch (route.view) {
      case 'home':
        return <HomeView onNavigate={handleNavigate} />;
      case 'participantes':
        return <ParticipantesView />;
      case 'sesiones':
        return <SesionesView onNavigate={handleNavigate} />;
      case 'sesion-form':
        return <SesionFormView sesionId={route.sesionId} onNavigate={handleNavigate} />;
      case 'sorteo':
        return <SorteoView sesionId={route.sesionId} onNavigate={handleNavigate} />;
      case 'cobrar':
        return <CobrarView sesionId={route.sesionId} onNavigate={handleNavigate} />;
      case 'operativa':
        return <OperativaView sesionId={route.sesionId} onNavigate={handleNavigate} />;
      case 'ajustes':
        return <AjustesView />;
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-[#11211C] dark:bg-[#0B1210] dark:text-[#ECF2F0] lg:flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-[#E2E8E5] lg:bg-white dark:lg:border-[#1E2E28] dark:lg:bg-[#101A17] no-print">
        <div className="flex h-16 items-center gap-3 border-b border-[#EDF1EF] px-5 dark:border-[#1E2E28]">
          <BrandMark />
          <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
            Pasanaku Digital
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Navegación principal">
          {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
            const active = activeNav === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleNavigate({ view: key } as AppRoute)}
                className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#E8F4F1] font-semibold text-[#0D7A63] dark:bg-[#15312A] dark:text-emerald-400'
                    : 'text-[#4A5E58] hover:bg-[#F2F5F4] hover:text-[#11211C] dark:text-[#9CB2AA] dark:hover:bg-[#182621] dark:hover:text-white'
                }`}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                {label}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#EDF1EF] p-4 dark:border-[#1E2E28]">
          <PWAInstallButton />
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-h-screen flex-1 flex-col min-w-0">
        {/* Mobile Top App Bar (compact 52px) */}
        <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between gap-4 border-b border-[#E2E8E5] bg-white/95 px-4 backdrop-blur-md dark:border-[#1E2E28] dark:bg-[#101A17]/95 lg:hidden no-print pt-safe">
          <button
            type="button"
            onClick={() => handleNavigate({ view: 'home' })}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <BrandMark />
            <span className="font-display text-base font-bold tracking-tight text-[#11211C] dark:text-[#ECF2F0]">
              Pasanaku Digital
            </span>
          </button>
          <PWAInstallButton compact />
        </header>

        <OfflineBanner />

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-10 lg:pt-8">
          {renderView()}
        </main>
      </div>

      {/* Mobile Bottom Thumb-Zone Navigation Bar (60px) */}
      <nav
        aria-label="Navegación móvil"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#E2E8E5] bg-white/95 backdrop-blur-md dark:border-[#1E2E28] dark:bg-[#101A17]/95 lg:hidden pb-safe no-print"
      >
        <div className="grid h-[60px] grid-cols-5 items-center">
          {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
            const active = activeNav === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleNavigate({ view: key } as AppRoute)}
                className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors ${
                  active
                    ? 'text-[#0D7A63] dark:text-emerald-400'
                    : 'text-[#61756E] hover:text-[#11211C] dark:text-[#8FA59D]'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[10px] font-semibold tracking-tight">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
}
