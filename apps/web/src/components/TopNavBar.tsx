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
      ? 'bg-[#526A49]'
      : connectionStatus === 'connecting' || connectionStatus === 'reconnecting'
        ? 'bg-[#E8B85C] animate-pulse'
        : 'bg-[#873C42]';

  return (
    <header className="sticky top-0 z-30 border-b border-[#805031]/40 bg-[#17110F]/92 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-[#E8B85C] hover:brightness-110"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E8B85C]/45 bg-[#38251B] p-1">
            <img
              src="/assets/props/mug.png"
              alt=""
              className="pixel-art h-full w-full object-contain"
              draggable={false}
            />
          </span>
          <span className="font-display text-lg font-bold tracking-wide">A Taverna</span>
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
                    ? 'bg-[#38251B] text-[#E8B85C] border border-[#E8B85C]/40'
                    : 'text-[#EAD7AD]/80 hover:bg-[#38251B]/60 hover:text-[#EAD7AD]'
                }`}
              >
                {item.icon}
                <span className="hidden sm:inline">{item.label}</span>
              </Link>
            );
          })}

          <div
            className="ml-1 inline-flex items-center gap-1.5 rounded-full border border-[#805031]/45 bg-[#241812] px-2.5 py-1 font-ui text-xs text-[#EAD7AD]/85"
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
