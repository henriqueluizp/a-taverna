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
import { soundManager } from '../audio/soundManager.js';
import { actionTypeToCharacterId, useTableFxStore } from '../animations/tableAnimations.js';

export function useSocketSync() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const socket = getSocket();
    let lastBlockSignatureKey = '';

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
      const next = parsed.data;
      const prev = useGameStore.getState().publicState;
      useGameStore.getState().setPublicState(next);

      const fx = useTableFxStore.getState();

      // Início de nova partida -> animação de embaralhamento e distribuição
      const isNewMatch =
        !prev ||
        prev.roomCode !== next.roomCode ||
        next.stateVersion < prev.stateVersion ||
        (prev.phase === 'finished' && next.phase !== 'finished');

      if (isNewMatch) {
        fx.enqueueFx({ kind: 'deal' });
        soundManager.playSfx('card-slide');
        const starter = next.players.find((p) => p.id === next.turnPlayer)?.nickname;
        if (starter) {
          fx.announce(`Partida iniciada! Rodada ${next.round}. Turno de ${starter}.`);
        }
        return;
      }

      // Declaração de bloqueio com personagem reivindicado -> assinatura visual do defensor
      const nextBlock = next.pendingAction?.block;
      const prevBlock = prev.pendingAction?.block;
      if (
        nextBlock &&
        (prevBlock?.by !== nextBlock.by ||
          prevBlock?.claimedCharacter !== nextBlock.claimedCharacter)
      ) {
        const key = `${next.round}:${next.pendingAction?.actor ?? ''}:${nextBlock.by}:${nextBlock.claimedCharacter}`;
        if (key !== lastBlockSignatureKey) {
          lastBlockSignatureKey = key;
          fx.enqueueFx({
            kind: 'character_signature',
            characterId: nextBlock.claimedCharacter,
            actorId: nextBlock.by,
            targetId:
              nextBlock.claimedCharacter === 'ladina' && next.pendingAction?.actor
                ? next.pendingAction.actor
                : nextBlock.by,
          });
        }
      }

      // Mudança de turno -> anúncio acessível
      if (prev.turnPlayer !== next.turnPlayer && next.phase !== 'finished') {
        const turnName = next.players.find((p) => p.id === next.turnPlayer)?.nickname ?? 'Jogador';
        fx.announce(`Rodada ${next.round}. Turno de ${turnName}.`);
      }

      // Diff de moedas confirmado pelo servidor -> moedas voando + SFX coin-drop
      let anyCoinChange = false;
      const gainers: Array<{ id: string; delta: number }> = [];
      const losers: Array<{ id: string; delta: number }> = [];

      for (const p of next.players) {
        const old = prev.players.find((op) => op.id === p.id);
        if (!old) continue;
        const delta = p.coins - old.coins;
        if (delta > 0) gainers.push({ id: p.id, delta });
        else if (delta < 0) losers.push({ id: p.id, delta: -delta });
      }

      if (gainers.length === 1 && losers.length === 1 && gainers[0]!.delta === losers[0]!.delta) {
        fx.enqueueFx({
          kind: 'coin_transfer',
          from: losers[0]!.id,
          to: gainers[0]!.id,
          amount: gainers[0]!.delta,
        });
        anyCoinChange = true;
      } else {
        for (const g of gainers) {
          fx.enqueueFx({ kind: 'coin_transfer', from: 'treasury', to: g.id, amount: g.delta });
          anyCoinChange = true;
        }
        for (const l of losers) {
          fx.enqueueFx({ kind: 'coin_transfer', from: l.id, to: 'treasury', amount: l.delta });
          anyCoinChange = true;
        }
      }

      if (anyCoinChange) {
        soundManager.playSfx('coin-drop');
      }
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
      const msg = target ? `${actor} declarou ${label} contra ${target}.` : `${actor} declarou ${label}.`;

      useGameStore.getState().pushBanner('gold', msg);
      const fx = useTableFxStore.getState();
      fx.announce(msg);

      const signatureChar =
        parsed.data.claimedCharacter ?? actionTypeToCharacterId(parsed.data.type);

      if (signatureChar) {
        fx.enqueueFx({
          kind: 'character_signature',
          characterId: signatureChar,
          actorId: parsed.data.actor,
          ...(parsed.data.target ? { targetId: parsed.data.target } : {}),
        });

        if (signatureChar === 'assassina' || signatureChar === 'barbaro') {
          soundManager.playSfx('attack-strike');
        } else if (signatureChar === 'guardiao') {
          soundManager.playSfx('block-shield');
        } else if (signatureChar === 'mercador') {
          soundManager.playSfx('coin-drop');
        } else {
          soundManager.playSfx('card-slide');
        }
      } else if (parsed.data.type === 'contratar_mercenario' && parsed.data.target) {
        fx.enqueueFx({
          kind: 'attack',
          actor: parsed.data.actor,
          target: parsed.data.target,
          label,
        });
        soundManager.playSfx('attack-strike');
      } else if (parsed.data.type === 'apostar_sorte') {
        soundManager.playSfx('mug-clink');
      } else {
        soundManager.playSfx('card-slide');
      }
    };

    const onChallengeResult = (raw: unknown) => {
      const parsed = ServerEvents['game:challenge-result'].safeParse(raw);
      if (!parsed.success) return;
      const players = useGameStore.getState().publicState?.players ?? [];
      const challenger = players.find((p) => p.id === parsed.data.challenger)?.nickname ?? 'Desafiante';
      const challenged = players.find((p) => p.id === parsed.data.challenged)?.nickname ?? 'Jogador';
      const fx = useTableFxStore.getState();

      fx.enqueueFx({
        kind: 'challenge',
        challenger: parsed.data.challenger,
        challenged: parsed.data.challenged,
        truthful: parsed.data.truthful,
      });
      soundManager.playSfx('challenge-tension');

      if (parsed.data.truthful) {
        const charName = parsed.data.revealedCharacter
          ? CHARACTERS[parsed.data.revealedCharacter].title
          : 'a carta';
        const msg = `${challenged} provou ter ${charName}! ${challenger} perde uma influência.`;
        useGameStore.getState().pushBanner('success', msg);
        fx.announce(msg);
      } else {
        const msg = `Blefe descoberto! ${challenged} mentiu para ${challenger}.`;
        useGameStore.getState().pushBanner('danger', msg);
        fx.announce(msg);
      }
    };

    const onBlockResult = (raw: unknown) => {
      const parsed = ServerEvents['game:block-result'].safeParse(raw);
      if (!parsed.success) return;
      const players = useGameStore.getState().publicState?.players ?? [];
      const blocker = players.find((p) => p.id === parsed.data.blocker)?.nickname ?? 'Jogador';
      const msg = parsed.data.succeeded
        ? `${blocker} bloqueou a ação com sucesso!`
        : `O bloqueio de ${blocker} falhou!`;

      useGameStore.getState().pushBanner(parsed.data.succeeded ? 'arcane' : 'danger', msg);
      const fx = useTableFxStore.getState();
      const pending = useGameStore.getState().publicState?.pendingAction;
      const inferredChar =
        pending?.block?.claimedCharacter ??
        (parsed.data.type === 'bloquear_roubo' ? 'ladina' : 'guardiao');
      const key = `${useGameStore.getState().publicState?.round ?? 0}:${pending?.actor ?? ''}:${parsed.data.blocker}:${inferredChar}`;

      if (parsed.data.succeeded && key !== lastBlockSignatureKey) {
        lastBlockSignatureKey = key;
        fx.enqueueFx({
          kind: 'character_signature',
          characterId: inferredChar,
          actorId: parsed.data.blocker,
          targetId:
            inferredChar === 'ladina' && pending?.actor ? pending.actor : parsed.data.blocker,
        });
      }

      fx.enqueueFx({
        kind: 'block',
        blocker: parsed.data.blocker,
        succeeded: parsed.data.succeeded,
      });
      fx.announce(msg);
      soundManager.playSfx('block-shield');
    };

    const onCardRevealed = (raw: unknown) => {
      const parsed = ServerEvents['game:card-revealed'].safeParse(raw);
      if (!parsed.success) return;
      const players = useGameStore.getState().publicState?.players ?? [];
      const name = players.find((p) => p.id === parsed.data.playerId)?.nickname ?? 'Jogador';
      const charTitle = CHARACTERS[parsed.data.character].title;
      const fx = useTableFxStore.getState();
      fx.enqueueFx({
        kind: 'card_reveal',
        playerId: parsed.data.playerId,
        character: parsed.data.character,
      });
      fx.announce(`${name} revelou ${charTitle}.`);
      soundManager.playSfx('card-slide');
    };

    const onPlayerEliminated = (raw: unknown) => {
      const parsed = ServerEvents['game:player-eliminated'].safeParse(raw);
      if (!parsed.success) return;
      const players = useGameStore.getState().publicState?.players ?? [];
      const name = players.find((p) => p.id === parsed.data.playerId)?.nickname ?? 'Um jogador';
      const msg = `${name} perdeu todas as influências e foi eliminado!`;
      useGameStore.getState().pushBanner('danger', msg);
      const fx = useTableFxStore.getState();
      fx.enqueueFx({ kind: 'elimination', playerId: parsed.data.playerId });
      fx.announce(msg);
      soundManager.playSfx('elimination');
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
      const fx = useTableFxStore.getState();
      fx.enqueueFx({ kind: 'event', name: parsed.data.name });
      fx.announce(`Evento da taverna: ${parsed.data.name}. ${parsed.data.description}`);
      soundManager.playSfx('event-fanfare');
    };

    const onGameFinished = (raw: unknown) => {
      const parsed = ServerEvents['game:finished'].safeParse(raw);
      if (!parsed.success) return;
      useGameStore.getState().setFinishedSummary({
        winner: parsed.data.winner,
        durationSeconds: parsed.data.durationSeconds,
        stats: parsed.data.stats,
      });
      const players = useGameStore.getState().publicState?.players ?? [];
      const winnerName = players.find((p) => p.id === parsed.data.winner)?.nickname ?? 'Campeão';
      const fx = useTableFxStore.getState();
      fx.enqueueFx({ kind: 'victory', winner: parsed.data.winner });
      fx.announce(`Fim da partida! Vitória de ${winnerName}!`);
      soundManager.playSfx('victory-fanfare');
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
    socket.on('game:card-revealed', onCardRevealed);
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
      socket.off('game:card-revealed', onCardRevealed);
      socket.off('game:player-eliminated', onPlayerEliminated);
      socket.off('game:event-triggered', onEventTriggered);
      socket.off('game:finished', onGameFinished);
      socket.off('chat:message', onChatMessage);
    };
  }, [navigate]);

  useEffect(() => {
    void location.pathname;
  }, [location.pathname]);
}
