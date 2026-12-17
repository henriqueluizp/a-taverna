import { Link, useLocation } from 'react-router';
import { BookIcon, SettingsIcon, TrophyIcon } from './Icons.js';
import { useSessionStore } from '../stores/useSessionStore.js';

export function TopNavBar() {
  const { pathname } = useLocation();
  const connectionStatus = useSessionStore((s) => s.connectionStatus);

  const navItems = [
    { to: '/como-jogar', label: 'Como jogar', icon: <BookIcon size={16} /> },
    { to: '/ranking', label: 'Ranking', icon: <TrophyIcon size={16} /> },
    { to: '/configuracoes', label: 'Configurações', icon: <SettingsIcon size={16} /> },
  ];

  const statusLabel =
    connectionStatus === 'connected'
      ? 'Conectado'
      : connectionStatus === 'connecting' || connectionStatus === 'reconnecting'
        ? 'Conectando...'
        : 'Desconectado';

  const statusDot =
    connectionStatus === 'connected'
      ? 'bg-[#3C8D63]'
      : connectionStatus === 'connecting' || connectionStatus === 'reconnecting'
        ? 'bg-[#E8B85C] animate-pulse'
        : 'bg-[#9E2B33]';

  return (
    <header className="sticky top-0 z-30 border-b border-[#C6923D]/40 bg-[#140B07]/88 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-[#F4D382] transition-transform hover:brightness-110"
        >
          <img
            src="/assets/logo-taverna.png"
            alt="A Taverna"
            className="h-11 w-auto drop-shadow-[0_3px_8px_rgba(0,0,0,0.75)]"
            draggable={false}
          />
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2" aria-label="Navegação principal">
          {navItems.map((item) => {
            const active = pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-ui text-xs sm:text-sm transition-colors ${
                  active
                    ? 'border border-[#E3B45A]/70 bg-[#361E13] text-[#F4D382]'
                    : 'border border-transparent text-[#F3E2BC]/85 hover:border-[#C6923D]/40 hover:bg-[#2B170F]/80 hover:text-[#F4D382]'
                }`}
              >
                {item.icon}
                <span className="hidden sm:inline">{item.label}</span>
              </Link>
            );
          })}

          <div
            className="ml-1 inline-flex items-center gap-1.5 rounded-full border border-[#C6923D]/45 bg-[#1D100B]/90 px-2.5 py-1 font-ui text-xs text-[#F3E2BC]/85"
            title={`Estado da conexão: ${statusLabel}`}
          >
            <span className={`h-2 w-2 rounded-full ${statusDot}`} />
            <span className="hidden md:inline">{statusLabel}</span>
          </div>
        </nav>
      </div>
    </header>
  );
}
