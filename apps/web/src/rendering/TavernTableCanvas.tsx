import { useEffect, useRef } from 'react';
import { Application, Container, Graphics, Sprite, Text, TextStyle } from 'pixi.js';
import type { PlayerId, PublicGameState, PublicPlayer } from '@taverna/shared';
import { ACTION_LABELS, CHARACTERS } from '@taverna/game-content';
import { PALETTE } from '@taverna/config';
import { AVATAR_META } from '../components/AvatarAndCard.js';
import { getRegisteredTexture } from './textureRegistry.js';

interface TavernTableCanvasProps {
  gameState: PublicGameState;
  selfId: PlayerId | null;
  reducedMotion: boolean;
  selectingTarget: boolean;
  validTargetIds: PlayerId[];
  selectedTargetId: PlayerId | null;
  onSelectTarget?: (playerId: PlayerId) => void;
}

interface EmberParticle {
  graphic: Graphics;
  x: number;
  y: number;
  vy: number;
  vx: number;
  alpha: number;
  life: number;
  maxLife: number;
}

function hexToNum(hex: string): number {
  return Number.parseInt(hex.replace('#', ''), 16);
}

function computeOpponentPositions(
  count: number,
  width: number,
  height: number,
): Array<{ x: number; y: number }> {
  if (count <= 0) return [];
  const cx = width / 2;
  const cy = height * 0.54;
  const rx = Math.min(width * 0.41, 460);
  const ry = Math.min(height * 0.38, 220);

  if (count === 1) {
    return [{ x: cx, y: Math.max(76, cy - ry) }];
  }

  // Distribui no arco superior (de ~200° até ~340°) para manter o jogador local embaixo
  const startAngle = Math.PI * 0.96;
  const endAngle = Math.PI * 2.04;
  const positions: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < count; i += 1) {
    const t = i / (count - 1);
    const angle = startAngle + t * (endAngle - startAngle);
    const x = cx + Math.cos(angle) * rx;
    const y = cy + Math.sin(angle) * ry;
    positions.push({
      x: Math.max(82, Math.min(width - 82, x)),
      y: Math.max(66, Math.min(height - 74, y)),
    });
  }
  return positions;
}

export function TavernTableCanvas({
  gameState,
  selfId,
  reducedMotion,
  selectingTarget,
  validTargetIds,
  selectedTargetId,
  onSelectTarget,
}: TavernTableCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<Application | null>(null);
  const layersRef = useRef<{
    bg: Container;
    table: Container;
    seats: Container;
    fx: Container;
    candles: Graphics[];
    embers: EmberParticle[];
  } | null>(null);

  const propsRef = useRef({
    gameState,
    selfId,
    reducedMotion,
    selectingTarget,
    validTargetIds,
    selectedTargetId,
    onSelectTarget,
  });
  propsRef.current = {
    gameState,
    selfId,
    reducedMotion,
    selectingTarget,
    validTargetIds,
    selectedTargetId,
    onSelectTarget,
  };

  const redrawSceneRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let destroyed = false;
    const app = new Application();

    const setup = async () => {
      const rect = host.getBoundingClientRect();
      await app.init({
        width: Math.max(320, Math.floor(rect.width)),
        height: Math.max(260, Math.floor(rect.height)),
        backgroundColor: hexToNum(PALETTE.bgDark),
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
      });

      if (destroyed) {
        app.destroy(true, { children: true });
        return;
      }

      appRef.current = app;
      host.innerHTML = '';
      host.appendChild(app.canvas);
      app.canvas.style.width = '100%';
      app.canvas.style.height = '100%';
      app.canvas.style.display = 'block';

      const bg = new Container();
      const table = new Container();
      const seats = new Container();
      const fx = new Container();

      app.stage.addChild(bg, table, seats, fx);

      const embers: EmberParticle[] = [];
      for (let i = 0; i < 16; i += 1) {
        const g = new Graphics();
        g.circle(0, 0, 1.5 + (i % 3) * 0.7).fill({ color: hexToNum(PALETTE.gold), alpha: 0.65 });
        fx.addChild(g);
        embers.push({
          graphic: g,
          x: Math.random() * app.screen.width,
          y: Math.random() * app.screen.height,
          vy: 0.18 + Math.random() * 0.35,
          vx: (Math.random() - 0.5) * 0.16,
          alpha: 0.25 + Math.random() * 0.45,
          life: Math.random() * 200,
          maxLife: 180 + Math.random() * 140,
        });
      }

      layersRef.current = { bg, table, seats, fx, candles: [], embers };

      const drawScene = () => {
        const layers = layersRef.current;
        if (!layers || !appRef.current) return;
        const { width, height } = appRef.current.screen;
        const current = propsRef.current;

        // 1. Fundo de tábuas escuras da taverna
        layers.bg.removeChildren();
        const bgG = new Graphics();
        bgG.rect(0, 0, width, height).fill(hexToNum(PALETTE.bgDark));

        const plankStep = 56;
        for (let x = 0; x < width; x += plankStep) {
          bgG.rect(x, 0, 2, height).fill({ color: hexToNum(PALETTE.woodDark), alpha: 0.38 });
        }
        // Brilho quente da lareira no centro
        bgG
          .ellipse(width / 2, height * 0.52, width * 0.46, height * 0.44)
          .fill({ color: hexToNum(PALETTE.woodLight), alpha: 0.14 });
        layers.bg.addChild(bgG);

        // 2. Mesa oval de madeira envelhecida
        layers.table.removeChildren();
        layers.candles = [];

        const cx = width / 2;
        const cy = height * 0.54;
        const tableRx = Math.min(width * 0.36, 370);
        const tableRy = Math.min(height * 0.28, 155);

        const tableG = new Graphics();
        // Sombra sob a mesa
        tableG
          .ellipse(cx, cy + 12, tableRx + 16, tableRy + 14)
          .fill({ color: 0x000000, alpha: 0.55 });
        // Borda externa de madeira clara + detalhe dourado
        tableG
          .ellipse(cx, cy, tableRx + 10, tableRy + 10)
          .fill(hexToNum(PALETTE.woodLight))
          .stroke({ color: hexToNum(PALETTE.gold), width: 2.2, alpha: 0.55 });
        // Tampo interno madeira escura
        tableG
          .ellipse(cx, cy, tableRx, tableRy)
          .fill(hexToNum(PALETTE.woodDark))
          .stroke({ color: 0x1a110c, width: 3 });

        // Linhas sutis das tábuas sobre o tampo
        for (let offset = -tableRy + 26; offset < tableRy; offset += 28) {
          const halfChord = Math.sqrt(Math.max(0, 1 - (offset * offset) / (tableRy * tableRy))) * tableRx;
          tableG
            .moveTo(cx - halfChord + 8, cy + offset)
            .lineTo(cx + halfChord - 8, cy + offset)
            .stroke({ color: 0x241610, width: 1.2, alpha: 0.55 });
        }

        // Emblema central da mesa
        tableG
          .ellipse(cx, cy, Math.min(92, tableRx * 0.34), Math.min(48, tableRy * 0.36))
          .stroke({ color: hexToNum(PALETTE.gold), width: 1.4, alpha: 0.28 });

        layers.table.addChild(tableG);

        // Baralho central + pilha de moedas
        const deckX = cx - 48;
        const deckY = cy - 18;
        const deckG = new Graphics();
        for (let i = 2; i >= 0; i -= 1) {
          deckG
            .roundRect(deckX - i * 2, deckY - i * 2, 34, 46, 5)
            .fill(hexToNum(PALETTE.bgDark))
            .stroke({ color: hexToNum(PALETTE.gold), width: 1.5, alpha: 0.75 });
        }
        layers.table.addChild(deckG);

        const deckLabel = new Text({
          text: `${current.gameState.deckCount}`,
          style: new TextStyle({
            fontFamily: 'Georgia, serif',
            fontSize: 13,
            fontWeight: 'bold',
            fill: PALETTE.gold,
          }),
        });
        deckLabel.anchor.set(0.5);
        deckLabel.position.set(deckX + 17, deckY + 23);
        layers.table.addChild(deckLabel);

        const deckCaption = new Text({
          text: 'Baralho',
          style: new TextStyle({
            fontFamily: 'system-ui, sans-serif',
            fontSize: 10,
            fill: PALETTE.parchment,
          }),
        });
        deckCaption.anchor.set(0.5);
        deckCaption.position.set(deckX + 17, deckY + 56);
        deckCaption.alpha = 0.72;
        layers.table.addChild(deckCaption);

        // Tesouro central (moedas)
        const coinX = cx + 42;
        const coinY = cy + 6;
        const coinsG = new Graphics();
        for (let i = 0; i < 4; i += 1) {
          coinsG
            .circle(coinX + (i % 2) * 10 - 5, coinY - i * 3, 9)
            .fill(hexToNum(PALETTE.gold))
            .stroke({ color: hexToNum(PALETTE.woodDark), width: 1.5 });
        }
        layers.table.addChild(coinsG);

        const roundText = new Text({
          text: `Rodada ${current.gameState.round}`,
          style: new TextStyle({
            fontFamily: 'Georgia, serif',
            fontSize: 12,
            fontWeight: 'bold',
            fill: PALETTE.parchment,
          }),
        });
        roundText.anchor.set(0.5);
        roundText.position.set(coinX + 2, coinY + 26);
        roundText.alpha = 0.85;
        layers.table.addChild(roundText);

        // Ação pendente no centro da mesa
        if (current.gameState.pendingAction) {
          const pa = current.gameState.pendingAction;
          const actorName =
            current.gameState.players.find((p) => p.id === pa.actor)?.nickname ?? 'Jogador';
          const targetName = pa.target
            ? current.gameState.players.find((p) => p.id === pa.target)?.nickname
            : null;
          const actionText = targetName
            ? `${actorName} → ${ACTION_LABELS[pa.type]} (${targetName})`
            : `${actorName} → ${ACTION_LABELS[pa.type]}`;

          const pillW = Math.min(width - 40, Math.max(220, actionText.length * 6.8 + 26));
          const pill = new Graphics();
          pill
            .roundRect(cx - pillW / 2, cy + tableRy - 36, pillW, 28, 10)
            .fill({ color: hexToNum(PALETTE.bgDark), alpha: 0.92 })
            .stroke({ color: hexToNum(PALETTE.gold), width: 1.5, alpha: 0.8 });
          layers.table.addChild(pill);

          const txt = new Text({
            text: actionText,
            style: new TextStyle({
              fontFamily: 'system-ui, sans-serif',
              fontSize: 11,
              fontWeight: '600',
              fill: PALETTE.gold,
            }),
          });
          txt.anchor.set(0.5);
          txt.position.set(cx, cy + tableRy - 22);
          layers.table.addChild(txt);
        }

        // Velas nas quinas superiores
        const candleCoords = [
          { x: 34, y: 34 },
          { x: width - 34, y: 34 },
        ];
        for (const c of candleCoords) {
          const glow = new Graphics();
          glow.circle(c.x, c.y, 26).fill({ color: hexToNum(PALETTE.gold), alpha: 0.16 });
          glow.circle(c.x, c.y, 9).fill({ color: 0xffe49e, alpha: 0.55 });
          glow.circle(c.x, c.y, 4).fill({ color: 0xffffff, alpha: 0.9 });
          layers.table.addChild(glow);
          layers.candles.push(glow);
        }

        // 3. Assentos dos adversários ao redor da mesa
        layers.seats.removeChildren();
        const ordered = [...current.gameState.players].sort((a, b) => a.seat - b.seat);
        const selfIndex = current.selfId ? ordered.findIndex((p) => p.id === current.selfId) : -1;
        let opponents: PublicPlayer[];
        if (selfIndex >= 0) {
          opponents = [...ordered.slice(selfIndex + 1), ...ordered.slice(0, selfIndex)];
        } else {
          opponents = ordered;
        }

        const positions = computeOpponentPositions(opponents.length, width, height);
        const compactSeats = opponents.length >= 6 || width < 640;
        const cardW = compactSeats ? 132 : 156;
        const cardH = compactSeats ? 78 : 88;

        opponents.forEach((player, idx) => {
          const pos = positions[idx];
          if (!pos) return;

          const isTurn = current.gameState.turnPlayer === player.id;
          const isValidTarget =
            current.selectingTarget && current.validTargetIds.includes(player.id);
          const isSelectedTarget = current.selectedTargetId === player.id;

          const seat = new Container();
          seat.position.set(pos.x - cardW / 2, pos.y - cardH / 2);

          if (isValidTarget && current.onSelectTarget) {
            seat.eventMode = 'static';
            seat.cursor = 'pointer';
            seat.on('pointertap', () => {
              current.onSelectTarget?.(player.id);
            });
          }

          const plate = new Graphics();
          const borderColor = isSelectedTarget
            ? hexToNum(PALETTE.gold)
            : isValidTarget
              ? hexToNum(PALETTE.wineRed)
              : isTurn
                ? hexToNum(PALETTE.gold)
                : hexToNum(PALETTE.woodLight);

          if (isTurn || isValidTarget) {
            plate
              .roundRect(-4, -4, cardW + 8, cardH + 8, 14)
              .fill({ color: isValidTarget ? hexToNum(PALETTE.wineRed) : hexToNum(PALETTE.gold), alpha: 0.22 });
          }

          plate
            .roundRect(0, 0, cardW, cardH, 11)
            .fill({
              color: player.eliminated ? 0x1a1412 : 0x281b14,
              alpha: player.eliminated ? 0.72 : 0.96,
            })
            .stroke({ color: borderColor, width: isTurn || isValidTarget ? 2.4 : 1.3 });
          seat.addChild(plate);

          // Avatar (usa textura registrada da Fase 6 se disponível, senão brasão procedural)
          const avatarTex = getRegisteredTexture(`avatar:${player.avatar}`);
          if (avatarTex) {
            const spr = new Sprite(avatarTex);
            spr.width = 30;
            spr.height = 30;
            spr.position.set(8, 8);
            seat.addChild(spr);
          } else {
            const meta = AVATAR_META[player.avatar] ?? {
              bg: PALETTE.woodLight,
              accent: PALETTE.gold,
              initials: player.nickname.slice(0, 2).toUpperCase(),
            };
            const avG = new Graphics();
            avG
              .roundRect(8, 8, 30, 30, 7)
              .fill(hexToNum(meta.bg))
              .stroke({ color: hexToNum(PALETTE.gold), width: 1.2, alpha: 0.7 });
            seat.addChild(avG);

            const avTxt = new Text({
              text: meta.initials,
              style: new TextStyle({
                fontFamily: 'Georgia, serif',
                fontSize: 11,
                fontWeight: 'bold',
                fill: meta.accent,
              }),
            });
            avTxt.anchor.set(0.5);
            avTxt.position.set(23, 23);
            seat.addChild(avTxt);
          }

          // Ponto de conexão
          const dot = new Graphics();
          dot
            .circle(36, 36, 4)
            .fill(player.connected ? hexToNum(PALETTE.mossGreen) : hexToNum(PALETTE.wineRed))
            .stroke({ color: 0x17110f, width: 1.2 });
          seat.addChild(dot);

          // Nome + tag BOT
          const shortName =
            player.nickname.length > 12 ? `${player.nickname.slice(0, 11)}…` : player.nickname;
          const nameTxt = new Text({
            text: player.isBot ? `${shortName} [BOT]` : shortName,
            style: new TextStyle({
              fontFamily: 'system-ui, sans-serif',
              fontSize: 11,
              fontWeight: '700',
              fill: player.eliminated ? '#8D7B6B' : PALETTE.parchment,
            }),
          });
          nameTxt.position.set(44, 9);
          seat.addChild(nameTxt);

          // Moedas + Influência + Proteção
          const statsTxt = new Text({
            text: `${player.coins} ouro  •  ${player.influence} inf.${player.protectedFromAssassin ? '  [Prot.]' : ''}`,
            style: new TextStyle({
              fontFamily: 'system-ui, sans-serif',
              fontSize: 10,
              fontWeight: '600',
              fill: PALETTE.gold,
            }),
          });
          statsTxt.position.set(44, 25);
          seat.addChild(statsTxt);

          // Cartas (ativas viradas + reveladas)
          const cardsRowY = compactSeats ? 45 : 49;
          let cardCursorX = 10;
          for (let i = 0; i < player.influence; i += 1) {
            const c = new Graphics();
            c.roundRect(cardCursorX, cardsRowY, 15, 20, 3)
              .fill(hexToNum(PALETTE.woodLight))
              .stroke({ color: hexToNum(PALETTE.gold), width: 1 });
            seat.addChild(c);
            cardCursorX += 18;
          }
          for (const rev of player.revealedCards) {
            const def = CHARACTERS[rev];
            const c = new Graphics();
            c.roundRect(cardCursorX, cardsRowY, 18, 20, 3)
              .fill(hexToNum(def.palette[0]))
              .stroke({ color: 0x17110f, width: 1 });
            c.alpha = 0.65;
            seat.addChild(c);

            const initial = new Text({
              text: def.name.slice(0, 1),
              style: new TextStyle({
                fontFamily: 'Georgia, serif',
                fontSize: 10,
                fontWeight: 'bold',
                fill: '#17110F',
              }),
            });
            initial.anchor.set(0.5);
            initial.position.set(cardCursorX + 9, cardsRowY + 10);
            seat.addChild(initial);
            cardCursorX += 21;
          }

          // Barra de suspeita (0..100)
          const barW = cardW - 20;
          const barY = cardH - 10;
          const barBg = new Graphics();
          barBg.roundRect(10, barY, barW, 4, 2).fill({ color: 0x120d0b, alpha: 0.9 });
          const suspColor =
            player.suspicion >= 60
              ? hexToNum(PALETTE.wineRed)
              : player.suspicion >= 30
                ? hexToNum(PALETTE.gold)
                : hexToNum(PALETTE.mossGreen);
          if (player.suspicion > 0) {
            barBg.roundRect(10, barY, (barW * player.suspicion) / 100, 4, 2).fill(suspColor);
          }
          seat.addChild(barBg);

          const suspLabel = new Text({
            text: `S:${player.suspicion}`,
            style: new TextStyle({
              fontFamily: 'system-ui, sans-serif',
              fontSize: 9,
              fill: PALETTE.parchment,
            }),
          });
          suspLabel.anchor.set(1, 0);
          suspLabel.position.set(cardW - 10, cardsRowY + 4);
          suspLabel.alpha = 0.72;
          seat.addChild(suspLabel);

          if (player.eliminated) {
            const elimTag = new Text({
              text: 'ELIMINADO',
              style: new TextStyle({
                fontFamily: 'system-ui, sans-serif',
                fontSize: 9,
                fontWeight: '800',
                fill: '#E3848B',
              }),
            });
            elimTag.anchor.set(1, 0);
            elimTag.position.set(cardW - 10, 9);
            seat.addChild(elimTag);
          } else if (isValidTarget) {
            const targetTag = new Text({
              text: 'ALVO',
              style: new TextStyle({
                fontFamily: 'system-ui, sans-serif',
                fontSize: 9,
                fontWeight: '800',
                fill: PALETTE.gold,
              }),
            });
            targetTag.anchor.set(1, 0);
            targetTag.position.set(cardW - 10, 9);
            seat.addChild(targetTag);
          }

          layers.seats.addChild(seat);
        });
      };

      redrawSceneRef.current = drawScene;
      drawScene();

      let tickTime = 0;
      app.ticker.add((ticker) => {
        const layers = layersRef.current;
        if (!layers) return;
        const reduced = propsRef.current.reducedMotion;
        if (reduced) {
          layers.fx.visible = false;
          return;
        }
        layers.fx.visible = true;
        tickTime += ticker.deltaTime * 0.05;

        // Oscilação sutil das velas
        layers.candles.forEach((candle, i) => {
          candle.alpha = 0.8 + Math.sin(tickTime * 2.4 + i * 1.7) * 0.16;
        });

        // Partículas discretas de brasa
        const w = app.screen.width;
        const h = app.screen.height;
        for (const ember of layers.embers) {
          ember.life += ticker.deltaTime;
          ember.y -= ember.vy * ticker.deltaTime;
          ember.x += ember.vx * ticker.deltaTime;
          if (ember.y < 10 || ember.life > ember.maxLife) {
            ember.x = Math.random() * w;
            ember.y = h - 10 - Math.random() * 40;
            ember.life = 0;
          }
          ember.graphic.position.set(ember.x, ember.y);
          ember.graphic.alpha =
            ember.alpha * Math.sin(Math.min(1, ember.life / ember.maxLife) * Math.PI);
        }
      });

      const observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry || !appRef.current) return;
        const nextW = Math.max(320, Math.floor(entry.contentRect.width));
        const nextH = Math.max(260, Math.floor(entry.contentRect.height));
        appRef.current.renderer.resize(nextW, nextH);
        drawScene();
      });
      observer.observe(host);

      return () => {
        observer.disconnect();
      };
    };

    let cleanupResize: (() => void) | undefined;
    void setup().then((fn) => {
      cleanupResize = fn;
    });

    return () => {
      destroyed = true;
      cleanupResize?.();
      if (appRef.current) {
        appRef.current.destroy(true, { children: true });
        appRef.current = null;
      }
      layersRef.current = null;
    };
  }, []);

  useEffect(() => {
    redrawSceneRef.current();
  }, [gameState, selfId, reducedMotion, selectingTarget, validTargetIds, selectedTargetId]);

  return (
    <div
      ref={hostRef}
      className="relative h-full w-full min-h-[280px] overflow-hidden rounded-2xl border border-[#805031]/55 bg-[#17110F] shadow-[inset_0_0_40px_rgba(0,0,0,0.65)]"
      aria-label="Mesa principal de A Taverna"
    />
  );
}
