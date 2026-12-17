import { useSessionStore } from '../stores/useSessionStore.js';
import { AlertIcon } from './Icons.js';

export function ConnectionBanner() {
  const status = useSessionStore((s) => s.connectionStatus);

  if (status === 'connected') return null;

  const text =
    status === 'reconnecting'
      ? 'Conexão perdida. Reconectando automaticamente à taverna...'
      : status === 'connecting'
        ? 'Conectando ao servidor da taverna...'
        : 'Desconectado do servidor. Aguardando retorno da rede...';

  return (
    <div
      role="status"
      className="fixed top-0 inset-x-0 z-50 flex items-center justify-center gap-2 bg-[#873C42] px-4 py-2 font-ui text-xs sm:text-sm font-medium text-[#EAD7AD] shadow-lg"
    >
      <AlertIcon size={16} className="shrink-0 text-[#E8B85C]" />
      <span>{text}</span>
    </div>
  );
}
