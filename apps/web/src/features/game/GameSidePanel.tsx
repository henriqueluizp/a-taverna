import { useEffect, useRef, useState } from 'react';
import type { ChatMessage, HistoryEntry } from '@taverna/shared';
import { ChatIcon, CloseIcon, ScrollIcon } from '../../components/Icons.js';
import { TavernButton } from '../../components/TavernButton.js';

interface GameSidePanelProps {
  history: HistoryEntry[];
  messages: ChatMessage[];
  chatEnabled: boolean;
  onSendChat: (text: string) => Promise<void>;
  onClose?: () => void;
}

export function GameSidePanel({
  history,
  messages,
  chatEnabled,
  onSendChat,
  onClose,
}: GameSidePanelProps) {
  const [tab, setTab] = useState<'historico' | 'chat'>('historico');
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history.length, messages.length, tab]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    setInput('');
    await onSendChat(text);
  };

  return (
    <aside className="tavern-panel flex h-full flex-col rounded-2xl p-3 font-ui">
      <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[#805031]/40 pb-2">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setTab('historico')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${
              tab === 'historico'
                ? 'bg-[#E8B85C] text-[#17110F]'
                : 'bg-[#17110F]/60 text-[#EAD7AD]/80 hover:text-[#E8B85C]'
            }`}
          >
            <ScrollIcon size={14} /> Histórico
          </button>
          <button
            type="button"
            onClick={() => setTab('chat')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${
              tab === 'chat'
                ? 'bg-[#E8B85C] text-[#17110F]'
                : 'bg-[#17110F]/60 text-[#EAD7AD]/80 hover:text-[#E8B85C]'
            }`}
          >
            <ChatIcon size={14} /> Chat ({messages.length})
          </button>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar painel lateral"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#805031]/50 text-[#EAD7AD]/80 hover:text-[#E8B85C]"
          >
            <CloseIcon size={15} />
          </button>
        )}
      </div>

      {tab === 'historico' ? (
        <div className="flex-1 space-y-1.5 overflow-y-auto pr-1 text-xs">
          {history.length === 0 ? (
            <p className="py-6 text-center text-[#EAD7AD]/55">A partida acabou de começar.</p>
          ) : (
            history.slice(-60).map((entry) => (
              <div
                key={entry.seq}
                className="rounded-lg border border-[#805031]/25 bg-[#17110F]/60 px-2.5 py-1.5 text-[#EAD7AD]/85"
              >
                <span className="mr-1.5 font-mono text-[10px] text-[#E8B85C]/70 tabular-nums">
                  #{entry.seq}
                </span>
                {entry.text}
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>
      ) : (
        <>
          <div className="flex-1 space-y-1.5 overflow-y-auto pr-1 text-xs">
            {messages.length === 0 ? (
              <p className="py-6 text-center text-[#EAD7AD]/55">Sem mensagens no chat.</p>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className="rounded-lg border border-[#805031]/25 bg-[#17110F]/65 px-2.5 py-1.5"
                >
                  <span className="font-semibold text-[#E8B85C]">
                    {msg.nickname}
                    {msg.isBot ? ' [BOT]' : ''}:{' '}
                  </span>
                  <span className="break-words text-[#EAD7AD]/90">{msg.text}</span>
                </div>
              ))
            )}
            <div ref={endRef} />
          </div>

          <form onSubmit={handleSubmit} className="mt-2.5 flex gap-1.5">
            <input
              type="text"
              maxLength={200}
              disabled={!chatEnabled}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={chatEnabled ? 'Falar na mesa...' : 'Chat desativado'}
              className="tavern-input flex-1 rounded-lg px-2.5 py-2 text-xs disabled:opacity-50"
            />
            <TavernButton
              type="submit"
              size="sm"
              variant="primary"
              disabled={!chatEnabled || !input.trim()}
            >
              Enviar
            </TavernButton>
          </form>
        </>
      )}
    </aside>
  );
}
