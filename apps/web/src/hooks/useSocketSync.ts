import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ServerEvents } from '@taverna/protocol';
import { ACTION_LABELS, CHARACTERS } from '@taverna/game-content';
import { emitWithAck, getSocket } from '../services/socket.js';
import { useSessionStore } from '../stores/useSessionStore.js';
import { useRoomStore } from '../stores/useRoomStore.js';
import { useGameStore } from '../stores/useGameStore.js';
import { useChatStore } from '../stores/useChatStore.js';
import { useToastStore } from '../stores/useToastStore.js';

export function useSocketSync() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const socket = getSocket();

    const tryResumeSession = async () => {
      const token = useSessionStore.getState().sessionToken;
      if (!token) return;
      const ack = await emitWithAck('session:resume', { token });
      if (!ack.ok) {
        if (ack.code === 'SESSION_NOT_FOUND' || ack.code === 'INVALID_SESSION') {
          useSessionStore.getState().clearSessionToken();
        }
      }
    };

    const onConnect = () => {
      useSessionStore.getState().setConnectionStatus('connected');
      void tryResumeSession();
    };

    const onDisconnect = () => {
      useSessionStore.getState().setConnectionStatus('reconnecting');
    };

    const onReconnectAttempt = () => {
      useSessionStore.getState().setConnectionStatus('reconnecting');
    };

    const onConnectError = () => {
      useSessionStore.getState().setConnectionStatus('disconnected');
    };

    const onSessionRestored = (raw: unknown) => {
      const parsed = ServerEvents['session:restored'].safeParse(raw);
      if (!parsed.success) return;
      useSessionStore.getState().setSessionRestored(parsed.data);
    };

    const onRoomState = (raw: unknown) => {
      const parsed = ServerEvents['room:state'].safeParse(raw);
      if (!parsed.success) return;
      const room = parsed.data;
      useRoomStore.getState().setRoom(room);

      const session = useSessionStore.getState();
      if (session.roomCode !== room.code) {
        useSessionStore.setState({ roomCode: room.code });
      }

      if (room.status === 'in_game') {
        if (!window.location.pathname.startsWith(`/game/${room.code}`)) {
          void navigate(`/game/${room.code}`, { replace: true });
        }
      } else if (room.status === 'lobby') {
        if (!window.location.pathname.startsWith(`/lobby/${room.code}`)) {
          void navigate(`/lobby/${room.code}`, { replace: true });
        }
      }
    };

    const onRoomList = (raw: unknown) => {
      const parsed = ServerEvents['room:list'].safeParse(raw);
      if (!parsed.success) return;
      useRoomStore.getState().setPublicRooms(parsed.data.rooms);
    };

    const onRoomError = (raw: unknown) => {
      const parsed = ServerEvents['room:error'].safeParse(raw);
      if (!parsed.success) return;
      useToastStore.getState().pushToast('error', parsed.data.message);
      if (parsed.data.code === 'FORBIDDEN' && parsed.data.message.includes('expulso')) {
        useRoomStore.getState().setRoom(null);
        useGameStore.getState().resetGame();
        useChatStore.getState().clearMessages();
        useSessionStore.getState().clearRoom();
        void navigate('/', { replace: true });
      }
    };

    const onPublicState = (raw: unknown) => {
      const parsed = ServerEvents['game:public-state'].safeParse(raw);
      if (!parsed.success) return;
      useGameStore.getState().setPublicState(parsed.data);
    };

    const onPrivateState = (raw: unknown) => {
      const parsed = ServerEvents['game:private-state'].safeParse(raw);
      if (!parsed.success) return;
      useGameStore.getState().setPrivateState(parsed.data);
    };

    const onActionDeclared = (raw: unknown) => {
      const parsed = ServerEvents['game:action-declared'].safeParse(raw);
      if (!parsed.success) return;
      const players = useGameStore.getState().publicState?.players ?? [];
      const actor = players.find((p) => p.id === parsed.data.actor)?.nickname ?? 'Alguém';
      const target = parsed.data.target
        ? players.find((p) => p.id === parsed.data.target)?.nickname
        : null;
      const label = ACTION_LABELS[parsed.data.type];
      useGameStore
        .getState()
        .pushBanner('gold', target ? `${actor} declarou ${label} contra ${target}.` : `${actor} declarou ${label}.`);
    };

    const onChallengeResult = (raw: unknown) => {
      const parsed = ServerEvents['game:challenge-result'].safeParse(raw);
      if (!parsed.success) return;
      const players = useGameStore.getState().publicState?.players ?? [];
      const challenger = players.find((p) => p.id === parsed.data.challenger)?.nickname ?? 'Desafiante';
      const challenged = players.find((p) => p.id === parsed.data.challenged)?.nickname ?? 'Jogador';
      if (parsed.data.truthful) {
        const charName = parsed.data.revealedCharacter
          ? CHARACTERS[parsed.data.revealedCharacter].title
          : 'a carta';
        useGameStore
          .getState()
          .pushBanner('success', `${challenged} provou ter ${charName}! ${challenger} perde uma influência.`);
      } else {
        useGameStore
          .getState()
          .pushBanner('danger', `Blefe descoberto! ${challenged} mentiu para ${challenger}.`);
      }
    };

    const onBlockResult = (raw: unknown) => {
      const parsed = ServerEvents['game:block-result'].safeParse(raw);
      if (!parsed.success) return;
      const players = useGameStore.getState().publicState?.players ?? [];
      const blocker = players.find((p) => p.id === parsed.data.blocker)?.nickname ?? 'Jogador';
      useGameStore
        .getState()
        .pushBanner(
          parsed.data.succeeded ? 'arcane' : 'danger',
          parsed.data.succeeded
            ? `${blocker} bloqueou a ação com sucesso!`
            : `O bloqueio de ${blocker} falhou!`,
        );
    };

    const onPlayerEliminated = (raw: unknown) => {
      const parsed = ServerEvents['game:player-eliminated'].safeParse(raw);
      if (!parsed.success) return;
      const players = useGameStore.getState().publicState?.players ?? [];
      const name = players.find((p) => p.id === parsed.data.playerId)?.nickname ?? 'Um jogador';
      useGameStore.getState().pushBanner('danger', `${name} perdeu todas as influências e foi eliminado!`);
    };

    const onEventTriggered = (raw: unknown) => {
      const parsed = ServerEvents['game:event-triggered'].safeParse(raw);
      if (!parsed.success) return;
      useGameStore.getState().setEventBanner({
        eventId: parsed.data.eventId,
        name: parsed.data.name,
        description: parsed.data.description,
        triggeredAt: Date.now(),
      });
    };

    const onGameFinished = (raw: unknown) => {
      const parsed = ServerEvents['game:finished'].safeParse(raw);
      if (!parsed.success) return;
      useGameStore.getState().setFinishedSummary({
        winner: parsed.data.winner,
        durationSeconds: parsed.data.durationSeconds,
        stats: parsed.data.stats,
      });
    };

    const onChatMessage = (raw: unknown) => {
      const parsed = ServerEvents['chat:message'].safeParse(raw);
      if (!parsed.success) return;
      const isSelf = parsed.data.from === useSessionStore.getState().playerId;
      useChatStore.getState().addMessage(parsed.data, !isSelf);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.io.on('reconnect_attempt', onReconnectAttempt);
    socket.on('connect_error', onConnectError);
    socket.on('session:restored', onSessionRestored);
    socket.on('room:state', onRoomState);
    socket.on('room:list', onRoomList);
    socket.on('room:error', onRoomError);
    socket.on('game:public-state', onPublicState);
    socket.on('game:private-state', onPrivateState);
    socket.on('game:action-declared', onActionDeclared);
    socket.on('game:challenge-result', onChallengeResult);
    socket.on('game:block-result', onBlockResult);
    socket.on('game:player-eliminated', onPlayerEliminated);
    socket.on('game:event-triggered', onEventTriggered);
    socket.on('game:finished', onGameFinished);
    socket.on('chat:message', onChatMessage);

    if (socket.connected) {
      onConnect();
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.io.off('reconnect_attempt', onReconnectAttempt);
      socket.off('connect_error', onConnectError);
      socket.off('session:restored', onSessionRestored);
      socket.off('room:state', onRoomState);
      socket.off('room:list', onRoomList);
      socket.off('room:error', onRoomError);
      socket.off('game:public-state', onPublicState);
      socket.off('game:private-state', onPrivateState);
      socket.off('game:action-declared', onActionDeclared);
      socket.off('game:challenge-result', onChallengeResult);
      socket.off('game:block-result', onBlockResult);
      socket.off('game:player-eliminated', onPlayerEliminated);
      socket.off('game:event-triggered', onEventTriggered);
      socket.off('game:finished', onGameFinished);
      socket.off('chat:message', onChatMessage);
    };
  }, [navigate]);

  // Se o jogador estiver em /lobby ou /game mas a sala for limpa, mantém consistente
  useEffect(() => {
    void location.pathname;
  }, [location.pathname]);
}
