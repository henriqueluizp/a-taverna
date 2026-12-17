import { useEffect, useRef } from 'react';
import { Application, Container, Graphics, Sprite, Text, TextStyle, TilingSprite } from 'pixi.js';
import type { PlayerId, PublicGameState, PublicPlayer } from '@taverna/shared';
import { ACTION_LABELS, CHARACTERS } from '@taverna/game-content';
import { PALETTE } from '@taverna/config';
import { AVATAR_META } from '../components/AvatarAndCard.js';
import { getRegisteredTexture, preloadDefaultTavernAssets } from './textureRegistry.js';
import { useTableFxStore, type TableFxEvent } from '../animations/tableAnimations.js';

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

interface ActiveAnim {
  elapsed: number;
  duration: number;
  delay: number;
  node: Container;
  update: (t: number) => void;
}

function hexToNum(hex: string): number {
  return Number.parseInt(hex.replace('#', ''), 16);
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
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
  const seatCoordsRef = useRef<Map<PlayerId, { x: number; y: number }>>(new Map());
  const activeAnimsRef = useRef<ActiveAnim[]>([]);
  const layersRef = useRef<{
    bg: Container;
    table: Container;
    seats: Container;
    anim: Container;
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
  const spawnFxRef = useRef<(ev: TableFxEvent) => void>(() => undefined);

  const fxQueue = useTableFxStore((s) => s.queue);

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
      const anim = new Container();
      const fx = new Container();

      app.stage.addChild(bg, table, seats, anim, fx);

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

      layersRef.current = { bg, table, seats, anim, fx, candles: [], embers };

      const getAnchorPoint = (who: PlayerId | 'treasury' | 'deck'): { x: number; y: number } => {
        const w = app.screen.width;
        const h = app.screen.height;
        const cx = w / 2;
        const cy = h * 0.54;
        if (who === 'treasury') return { x: cx + 44, y: cy + 6 };
        if (who === 'deck') return { x: cx - 34, y: cy + 4 };
        if (who === propsRef.current.selfId) return { x: cx, y: h - 18 };
        return seatCoordsRef.current.get(who) ?? { x: cx, y: cy };
      };

      const addAnim = (item: ActiveAnim) => {
        const layers = layersRef.current;
        if (!layers) return;
        layers.anim.addChild(item.node);
        activeAnimsRef.current.push(item);
      };

      const spawnFx = (ev: TableFxEvent) => {
        const layers = layersRef.current;
        if (!layers || propsRef.current.reducedMotion) return;
        const w = app.screen.width;
        const h = app.screen.height;
        const cx = w / 2;
        const cy = h * 0.54;

        switch (ev.kind) {
          case 'deal': {
            const deckPos = getAnchorPoint('deck');
            const backTex = getRegisteredTexture('card:back');
            const targets = propsRef.current.gameState.players.map((p) => getAnchorPoint(p.id));
            targets.forEach((pt, idx) => {
              const node = new Container();
              if (backTex) {
                const spr = new Sprite(backTex);
                spr.anchor.set(0.5);
                spr.width = 24;
                spr.height = 32;
                node.addChild(spr);
              } else {
                const g = new Graphics();
                g.roundRect(-12, -16, 24, 32, 3)
                  .fill(hexToNum(PALETTE.woodLight))
                  .stroke({ color: hexToNum(PALETTE.gold), width: 1.5 });
                node.addChild(g);
              }
              node.position.set(deckPos.x, deckPos.y);
              addAnim({
                elapsed: 0,
                duration: 0.48,
                delay: idx * 0.06,
                node,
                update: (t) => {
                  const e = easeOutCubic(t);
                  node.position.set(
                    deckPos.x + (pt.x - deckPos.x) * e,
                    deckPos.y + (pt.y - deckPos.y) * e - Math.sin(t * Math.PI) * 28,
                  );
                  node.rotation = (1 - e) * 0.6;
                  node.alpha = t < 0.85 ? 1 : (1 - t) / 0.15;
                },
              });
            });
            break;
          }

          case 'coin_transfer': {
            const fromPt = getAnchorPoint(ev.from);
            const toPt = getAnchorPoint(ev.to);
            const coinTex = getRegisteredTexture('prop:coin');
            const count = Math.min(5, Math.max(1, ev.amount));
            for (let i = 0; i < count; i += 1) {
              const node = new Container();
              if (coinTex) {
                const spr = new Sprite(coinTex);
                spr.anchor.set(0.5);
                spr.width = 20;
                spr.height = 20;
                node.addChild(spr);
              } else {
                const g = new Graphics();
                g.circle(0, 0, 8)
                  .fill(hexToNum(PALETTE.gold))
                  .stroke({ color: hexToNum(PALETTE.woodDark), width: 1.5 });
                node.addChild(g);
              }
              const jitterX = (i - (count - 1) / 2) * 10;
              node.position.set(fromPt.x, fromPt.y);
              addAnim({
                elapsed: 0,
                duration: 0.55,
                delay: i * 0.07,
                node,
                update: (t) => {
                  const e = easeOutCubic(t);
                  node.position.set(
                    fromPt.x + (toPt.x - fromPt.x) * e + jitterX * Math.sin(t * Math.PI),
                    fromPt.y + (toPt.y - fromPt.y) * e - Math.sin(t * Math.PI) * 38,
                  );
                  node.scale.set(0.9 + Math.sin(t * Math.PI) * 0.25);
                  node.alpha = t < 0.85 ? 1 : (1 - t) / 0.15;
                },
              });
            }
            break;
          }

          case 'card_swap': {
            const pA = getAnchorPoint(ev.actor);
            const pB = ev.target ? getAnchorPoint(ev.target) : getAnchorPoint('deck');
            const backTex = getRegisteredTexture('card:back');
            [
              [pA, pB, 1],
              [pB, pA, -1],
            ].forEach(([start, end, dir]) => {
              const s = start as { x: number; y: number };
              const ePt = end as { x: number; y: number };
              const sign = dir as number;
              const node = new Container();
              if (backTex) {
                const spr = new Sprite(backTex);
                spr.anchor.set(0.5);
                spr.width = 24;
                spr.height = 32;
                node.addChild(spr);
              } else {
                const g = new Graphics();
                g.roundRect(-12, -16, 24, 32, 3).fill(hexToNum(PALETTE.arcaneBlue));
                node.addChild(g);
              }
              addAnim({
                elapsed: 0,
                duration: 0.6,
                delay: 0,
                node,
                update: (t) => {
                  const e = easeOutCubic(t);
                  node.position.set(
                    s.x + (ePt.x - s.x) * e,
                    s.y + (ePt.y - s.y) * e + Math.sin(t * Math.PI) * 26 * sign,
                  );
                  node.rotation = Math.sin(t * Math.PI) * 0.35 * sign;
                  node.alpha = t < 0.85 ? 1 : (1 - t) / 0.15;
                },
              });
            });
            break;
          }

          case 'attack': {
            const targetPt = getAnchorPoint(ev.target);
            const node = new Container();
            node.position.set(targetPt.x, targetPt.y);
            const slash = new Graphics();
            slash
              .moveTo(-28, -22)
              .lineTo(28, 22)
              .stroke({ color: hexToNum(PALETTE.wineRed), width: 5, alpha: 0.95 })
              .moveTo(-24, -20)
              .lineTo(24, 20)
              .stroke({ color: 0xfce19d, width: 2, alpha: 0.9 });
            const ring = new Graphics();
            ring.circle(0, 0, 24).stroke({ color: hexToNum(PALETTE.wineRed), width: 3 });
            node.addChild(ring, slash);
            addAnim({
              elapsed: 0,
              duration: 0.65,
              delay: 0,
              node,
              update: (t) => {
                const e = easeOutCubic(t);
                ring.scale.set(0.6 + e * 1.4);
                ring.alpha = 1 - t;
                slash.scale.set(0.5 + e * 0.8);
                slash.alpha = t < 0.5 ? 1 : (1 - t) * 2;
              },
            });
            break;
          }

          case 'block': {
            const blockerPt = getAnchorPoint(ev.blocker);
            const node = new Container();
            node.position.set(blockerPt.x, blockerPt.y);
            const shieldTex = getRegisteredTexture('prop:shield');
            if (shieldTex) {
              const spr = new Sprite(shieldTex);
              spr.anchor.set(0.5);
              spr.width = 40;
              spr.height = 40;
              node.addChild(spr);
            } else {
              const g = new Graphics();
              g.circle(0, 0, 20).stroke({ color: hexToNum(PALETTE.gold), width: 3 });
              node.addChild(g);
            }
            addAnim({
              elapsed: 0,
              duration: 0.85,
              delay: 0,
              node,
              update: (t) => {
                const e = easeOutCubic(t);
                node.scale.set(0.5 + e * 0.85);
                node.alpha = t < 0.7 ? 1 : (1 - t) / 0.3;
              },
            });
            break;
          }

          case 'challenge': {
            const node = new Container();
            node.position.set(cx, cy - 10);
            const badgeColor = ev.truthful ? hexToNum(PALETTE.mossGreen) : hexToNum(PALETTE.wineRed);
            const pill = new Graphics();
            pill
              .roundRect(-86, -20, 172, 40, 12)
              .fill({ color: hexToNum(PALETTE.bgDark), alpha: 0.95 })
              .stroke({ color: badgeColor, width: 2.5 });
            const txt = new Text({
              text: ev.truthful ? 'VERDADE COMPROVADA!' : 'BLEFE DESCOBERTO!',
              style: new TextStyle({
                fontFamily: 'Georgia, serif',
                fontSize: 12,
                fontWeight: 'bold',
                fill: ev.truthful ? '#A7D196' : '#F29DA3',
              }),
            });
            txt.anchor.set(0.5);
            node.addChild(pill, txt);
            addAnim({
              elapsed: 0,
              duration: 1.5,
              delay: 0,
              node,
              update: (t) => {
                const pop = t < 0.2 ? 0.7 + easeOutCubic(t / 0.2) * 0.35 : 1.0;
                node.scale.set(pop);
                node.position.y = cy - 10 - t * 14;
                node.alpha = t < 0.75 ? 1 : (1 - t) / 0.25;
              },
            });
            break;
          }

          case 'card_reveal': {
            const pt = getAnchorPoint(ev.playerId);
            const node = new Container();
            node.position.set(pt.x, pt.y);
            const charTex = getRegisteredTexture(`character:${ev.character}`);
            if (charTex) {
              const spr = new Sprite(charTex);
              spr.anchor.set(0.5);
              spr.width = 48;
              spr.height = 64;
              node.addChild(spr);
            } else {
              const g = new Graphics();
              g.roundRect(-24, -32, 48, 64, 6)
                .fill(hexToNum(CHARACTERS[ev.character].palette[0]))
                .stroke({ color: hexToNum(PALETTE.gold), width: 2 });
              node.addChild(g);
            }
            addAnim({
              elapsed: 0,
              duration: 1.1,
              delay: 0,
              node,
              update: (t) => {
                const e = easeOutCubic(Math.min(1, t * 2));
                node.scale.set(0.5 + e * 0.65);
                node.position.y = pt.y - t * 24;
                node.alpha = t < 0.7 ? 1 : (1 - t) / 0.3;
              },
            });
            break;
          }

          case 'elimination': {
            const pt = getAnchorPoint(ev.playerId);
            const node = new Container();
            node.position.set(pt.x, pt.y);
            const ring = new Graphics();
            ring.circle(0, 0, 28).stroke({ color: hexToNum(PALETTE.wineRed), width: 4 });
            const txt = new Text({
              text: 'ELIMINADO',
              style: new TextStyle({
                fontFamily: 'Georgia, serif',
                fontSize: 13,
                fontWeight: 'bold',
                fill: '#F29DA3',
              }),
            });
            txt.anchor.set(0.5);
            node.addChild(ring, txt);
            addAnim({
              elapsed: 0,
              duration: 1.4,
              delay: 0,
              node,
              update: (t) => {
                ring.scale.set(0.7 + easeOutCubic(t) * 1.5);
                ring.alpha = 1 - t;
                txt.position.y = -t * 22;
                txt.alpha = t < 0.7 ? 1 : (1 - t) / 0.3;
              },
            });
            break;
          }

          case 'event': {
            const node = new Container();
            node.position.set(cx, cy);
            const wave = new Graphics();
            wave.circle(0, 0, 40).stroke({ color: hexToNum(PALETTE.gold), width: 3 });
            const txt = new Text({
              text: `EVENTO: ${ev.name.toUpperCase()}`,
              style: new TextStyle({
                fontFamily: 'Georgia, serif',
                fontSize: 13,
                fontWeight: 'bold',
                fill: PALETTE.gold,
              }),
            });
            txt.anchor.set(0.5);
            node.addChild(wave, txt);
            addAnim({
              elapsed: 0,
              duration: 1.6,
              delay: 0,
              node,
              update: (t) => {
                wave.scale.set(0.6 + easeOutCubic(t) * 3.2);
                wave.alpha = 1 - t;
                txt.position.y = -18 - t * 20;
                txt.alpha = t < 0.75 ? 1 : (1 - t) / 0.25;
              },
            });
            break;
          }

          case 'victory': {
            const coinTex = getRegisteredTexture('prop:coin');
            for (let i = 0; i < 14; i += 1) {
              const node = new Container();
              if (coinTex) {
                const spr = new Sprite(coinTex);
                spr.anchor.set(0.5);
                spr.width = 20;
                spr.height = 20;
                node.addChild(spr);
              } else {
                const g = new Graphics();
                g.circle(0, 0, 7).fill(hexToNum(PALETTE.gold));
                node.addChild(g);
              }
              const startX = cx + (Math.random() - 0.5) * Math.min(w * 0.7, 420);
              const driftX = (Math.random() - 0.5) * 60;
              addAnim({
                elapsed: 0,
                duration: 1.6 + Math.random() * 0.6,
                delay: i * 0.06,
                node,
                update: (t) => {
                  node.position.set(startX + driftX * t, -16 + (h + 32) * t);
                  node.rotation = t * 6;
                  node.alpha = t < 0.8 ? 1 : (1 - t) / 0.2;
                },
              });
            }
            break;
          }
        }
      };

      spawnFxRef.current = spawnFx;

      const drawScene = () => {
        const layers = layersRef.current;
        if (!layers || !appRef.current) return;
        const { width, height } = appRef.current.screen;
        const current = propsRef.current;

        // 1. Fundo de tábuas de madeira pixel art 16-bit
        layers.bg.removeChildren();
        const woodTex = getRegisteredTexture('prop:wood-tile');
        if (woodTex) {
          const tile = new TilingSprite({ texture: woodTex, width, height });
          tile.alpha = 0.42;
          layers.bg.addChild(tile);
        }
        const bgG = new Graphics();
        bgG.rect(0, 0, width, height).fill({ color: hexToNum(PALETTE.bgDark), alpha: woodTex ? 0.58 : 1 });
        // Brilho quente da lareira no centro
        bgG
          .ellipse(width / 2, height * 0.52, width * 0.46, height * 0.44)
          .fill({ color: hexToNum(PALETTE.woodLight), alpha: 0.16 });
        layers.bg.addChild(bgG);

        // 2. Mesa oval de madeira envelhecida
        layers.table.removeChildren();
        layers.candles = [];

        const cx = width / 2;
        const cy = height * 0.54;
        const tableRx = Math.min(width * 0.36, 370);
        const tableRy = Math.min(height * 0.28, 155);

        const tableG = new Graphics();
        tableG
          .ellipse(cx, cy + 12, tableRx + 16, tableRy + 14)
          .fill({ color: 0x000000, alpha: 0.55 });
        tableG
          .ellipse(cx, cy, tableRx + 10, tableRy + 10)
          .fill(hexToNum(PALETTE.woodLight))
          .stroke({ color: hexToNum(PALETTE.gold), width: 2.2, alpha: 0.55 });
        tableG
          .ellipse(cx, cy, tableRx, tableRy)
          .fill(hexToNum(PALETTE.woodDark))
          .stroke({ color: 0x1a110c, width: 3 });

        for (let offset = -tableRy + 26; offset < tableRy; offset += 28) {
          const halfChord = Math.sqrt(Math.max(0, 1 - (offset * offset) / (tableRy * tableRy))) * tableRx;
          tableG
            .moveTo(cx - halfChord + 8, cy + offset)
            .lineTo(cx + halfChord - 8, cy + offset)
            .stroke({ color: 0x241610, width: 1.2, alpha: 0.55 });
        }

        tableG
          .ellipse(cx, cy, Math.min(92, tableRx * 0.34), Math.min(48, tableRy * 0.36))
          .stroke({ color: hexToNum(PALETTE.gold), width: 1.4, alpha: 0.28 });

        layers.table.addChild(tableG);

        // Caneca pixel art decorativa na borda esquerda da mesa
        const mugTex = getRegisteredTexture('prop:mug');
        if (mugTex && tableRx > 190) {
          const mugSpr = new Sprite(mugTex);
          mugSpr.anchor.set(0.5);
          mugSpr.width = 30;
          mugSpr.height = 30;
          mugSpr.position.set(cx - tableRx + 36, cy + 18);
          mugSpr.alpha = 0.88;
          layers.table.addChild(mugSpr);
        }

        // Baralho central com sprite 16-bit card-back.png
        const deckX = cx - 50;
        const deckY = cy - 22;
        const cardBackTex = getRegisteredTexture('card:back');
        if (cardBackTex) {
          for (let i = 2; i >= 0; i -= 1) {
            const spr = new Sprite(cardBackTex);
            spr.width = 36;
            spr.height = 48;
            spr.position.set(deckX - i * 2, deckY - i * 2);
            layers.table.addChild(spr);
          }
        } else {
          const deckG = new Graphics();
          for (let i = 2; i >= 0; i -= 1) {
            deckG
              .roundRect(deckX - i * 2, deckY - i * 2, 36, 48, 5)
              .fill(hexToNum(PALETTE.bgDark))
              .stroke({ color: hexToNum(PALETTE.gold), width: 1.5, alpha: 0.75 });
          }
          layers.table.addChild(deckG);
        }

        const deckPill = new Graphics();
        deckPill
          .roundRect(deckX + 4, deckY + 14, 28, 20, 6)
          .fill({ color: hexToNum(PALETTE.bgDark), alpha: 0.88 })
          .stroke({ color: hexToNum(PALETTE.gold), width: 1 });
        layers.table.addChild(deckPill);

        const deckLabel = new Text({
          text: `${current.gameState.deckCount}`,
          style: new TextStyle({
            fontFamily: 'Georgia, serif',
            fontSize: 12,
            fontWeight: 'bold',
            fill: PALETTE.gold,
          }),
        });
        deckLabel.anchor.set(0.5);
        deckLabel.position.set(deckX + 18, deckY + 24);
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
        deckCaption.position.set(deckX + 18, deckY + 57);
        deckCaption.alpha = 0.76;
        layers.table.addChild(deckCaption);

        // Tesouro central (sprites coin.png empilhados)
        const coinX = width < 480 ? cx + 24 : cx + 44;
        const coinY = cy + 6;
        const coinTex = getRegisteredTexture('prop:coin');
        if (coinTex) {
          for (let i = 0; i < 4; i += 1) {
            const spr = new Sprite(coinTex);
            spr.anchor.set(0.5);
            spr.width = 20;
            spr.height = 20;
            spr.position.set(coinX + (i % 2) * 10 - 5, coinY - i * 4);
            layers.table.addChild(spr);
          }
        } else {
          const coinsG = new Graphics();
          for (let i = 0; i < 4; i += 1) {
            coinsG
              .circle(coinX + (i % 2) * 10 - 5, coinY - i * 3, 9)
              .fill(hexToNum(PALETTE.gold))
              .stroke({ color: hexToNum(PALETTE.woodDark), width: 1.5 });
          }
          layers.table.addChild(coinsG);
        }

        const roundText = new Text({
          text: `Rodada ${current.gameState.round}`,
          style: new TextStyle({
            fontFamily: 'Georgia, serif',
            fontSize: width < 480 ? 10.5 : 12,
            fontWeight: 'bold',
            fill: PALETTE.parchment,
          }),
        });
        roundText.anchor.set(0.5);
        roundText.position.set(coinX, coinY + 26);
        roundText.alpha = 0.88;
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

        // Velas pixel art nas quinas superiores
        const candleTex = getRegisteredTexture('prop:candle');
        const candleCoords = [
          { x: 30, y: 34 },
          { x: width - 30, y: 34 },
        ];
        for (const c of candleCoords) {
          const glow = new Graphics();
          glow.circle(c.x, c.y - 8, 28).fill({ color: hexToNum(PALETTE.gold), alpha: 0.16 });
          layers.table.addChild(glow);
          layers.candles.push(glow);

          if (candleTex) {
            const spr = new Sprite(candleTex);
            spr.anchor.set(0.5);
            spr.width = 28;
            spr.height = 38;
            spr.position.set(c.x, c.y);
            layers.table.addChild(spr);
          } else {
            glow.circle(c.x, c.y, 9).fill({ color: 0xffe49e, alpha: 0.55 });
            glow.circle(c.x, c.y, 4).fill({ color: 0xffffff, alpha: 0.9 });
          }
        }

        // 3. Assentos dos adversários ao redor da mesa
        layers.seats.removeChildren();
        seatCoordsRef.current.clear();

        const ordered = [...current.gameState.players].sort((a, b) => a.seat - b.seat);
        const selfIndex = current.selfId ? ordered.findIndex((p) => p.id === current.selfId) : -1;
        let opponents: PublicPlayer[];
        if (selfIndex >= 0) {
          opponents = [...ordered.slice(selfIndex + 1), ...ordered.slice(0, selfIndex)];
        } else {
          opponents = ordered;
        }

        const positions = computeOpponentPositions(opponents.length, width, height);
        const isNarrowMobile = width < 480;
        const compactSeats = opponents.length >= 6 || width < 640;
        const cardW = compactSeats ? 136 : 162;
        const cardH = compactSeats ? 82 : 92;
        const seatScale = isNarrowMobile ? 0.78 : 1;
        const scaledW = cardW * seatScale;
        const scaledH = cardH * seatScale;
        const shieldTex = getRegisteredTexture('prop:shield');

        opponents.forEach((player, idx) => {
          const pos = positions[idx];
          if (!pos) return;
          // Em telas estreitas de celular, afasta assentos laterais para as bordas para liberar o centro da mesa
          const adjustedX = isNarrowMobile
            ? Math.max(scaledW / 2 + 6, Math.min(width - scaledW / 2 - 6, pos.x < width * 0.4 ? pos.x - 16 : pos.x > width * 0.6 ? pos.x + 16 : pos.x))
            : pos.x;
          const adjustedY = isNarrowMobile
            ? Math.max(scaledH / 2 + 8, Math.min(height - scaledH / 2 - 8, pos.y > height * 0.42 ? pos.y + 18 : pos.y - 6))
            : pos.y;
          seatCoordsRef.current.set(player.id, { x: adjustedX, y: adjustedY });

          const isTurn = current.gameState.turnPlayer === player.id;
          const isValidTarget =
            current.selectingTarget && current.validTargetIds.includes(player.id);
          const isSelectedTarget = current.selectedTargetId === player.id;

          const seat = new Container();
          seat.scale.set(seatScale);
          seat.position.set(adjustedX - scaledW / 2, adjustedY - scaledH / 2);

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

          // Avatar pixel art 16-bit
          const avatarTex = getRegisteredTexture(`avatar:${player.avatar}`);
          if (avatarTex) {
            const spr = new Sprite(avatarTex);
            spr.width = 32;
            spr.height = 32;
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
              .roundRect(8, 8, 32, 32, 7)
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
            avTxt.position.set(24, 24);
            seat.addChild(avTxt);
          }

          // Ponto de conexão
          const dot = new Graphics();
          dot
            .circle(38, 38, 4)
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
          nameTxt.position.set(46, 9);
          seat.addChild(nameTxt);

          // Moedas + Influência
          const statsTxt = new Text({
            text: `${player.coins} ouro  •  ${player.influence} inf.`,
            style: new TextStyle({
              fontFamily: 'system-ui, sans-serif',
              fontSize: 10,
              fontWeight: '600',
              fill: PALETTE.gold,
            }),
          });
          statsTxt.position.set(46, 25);
          seat.addChild(statsTxt);

          // Escudo pixel art quando protegido pelo Guardião
          if (player.protectedFromAssassin && shieldTex) {
            const sh = new Sprite(shieldTex);
            sh.width = 16;
            sh.height = 16;
            sh.position.set(cardW - 22, 23);
            seat.addChild(sh);
          }

          // Cartas (ativas viradas + reveladas com sprites 16-bit)
          const cardsRowY = compactSeats ? 46 : 50;
          let cardCursorX = 10;
          for (let i = 0; i < player.influence; i += 1) {
            if (cardBackTex) {
              const spr = new Sprite(cardBackTex);
              spr.width = 17;
              spr.height = 23;
              spr.position.set(cardCursorX, cardsRowY);
              seat.addChild(spr);
            } else {
              const c = new Graphics();
              c.roundRect(cardCursorX, cardsRowY, 17, 23, 3)
                .fill(hexToNum(PALETTE.woodLight))
                .stroke({ color: hexToNum(PALETTE.gold), width: 1 });
              seat.addChild(c);
            }
            cardCursorX += 20;
          }
          for (const rev of player.revealedCards) {
            const charTex = getRegisteredTexture(`character:${rev}`);
            if (charTex) {
              const spr = new Sprite(charTex);
              spr.width = 18;
              spr.height = 23;
              spr.position.set(cardCursorX, cardsRowY);
              spr.alpha = 0.72;
              seat.addChild(spr);
            } else {
              const def = CHARACTERS[rev];
              const c = new Graphics();
              c.roundRect(cardCursorX, cardsRowY, 18, 23, 3)
                .fill(hexToNum(def.palette[0]))
                .stroke({ color: 0x17110f, width: 1 });
              c.alpha = 0.65;
              seat.addChild(c);
            }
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
          suspLabel.position.set(cardW - 10, cardsRowY + 6);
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

      // Carrega os sprites pixel art 16-bit e redesenha imediatamente ao concluir
      void preloadDefaultTavernAssets().then(() => {
        if (!destroyed) {
          drawScene();
        }
      });

      let tickTime = 0;
      app.ticker.add((ticker) => {
        const layers = layersRef.current;
        if (!layers) return;
        const reduced = propsRef.current.reducedMotion;
        const dtSec = ticker.deltaMS / 1000;

        if (reduced) {
          layers.fx.visible = false;
          if (activeAnimsRef.current.length > 0) {
            for (const a of activeAnimsRef.current) {
              a.node.destroy({ children: true });
            }
            activeAnimsRef.current = [];
            layers.anim.removeChildren();
          }
          return;
        }

        layers.fx.visible = true;
        tickTime += ticker.deltaTime * 0.05;

        // Oscilação sutil das velas
        layers.candles.forEach((candle, i) => {
          candle.alpha = 0.78 + Math.sin(tickTime * 2.4 + i * 1.7) * 0.18;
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

        // Atualiza animações de eventos confirmados pelo servidor
        const nextAnims: ActiveAnim[] = [];
        for (const a of activeAnimsRef.current) {
          if (a.delay > 0) {
            a.delay -= dtSec;
            a.node.visible = false;
            nextAnims.push(a);
            continue;
          }
          a.node.visible = true;
          a.elapsed += dtSec;
          const t = Math.min(1, a.elapsed / a.duration);
          a.update(t);
          if (t >= 1) {
            layers.anim.removeChild(a.node);
            a.node.destroy({ children: true });
          } else {
            nextAnims.push(a);
          }
        }
        activeAnimsRef.current = nextAnims;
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
      for (const a of activeAnimsRef.current) {
        a.node.destroy({ children: true });
      }
      activeAnimsRef.current = [];
      if (appRef.current) {
        appRef.current.destroy(true, { children: true });
        appRef.current = null;
      }
      layersRef.current = null;
      seatCoordsRef.current.clear();
    };
  }, []);

  useEffect(() => {
    redrawSceneRef.current();
  }, [gameState, selfId, reducedMotion, selectingTarget, validTargetIds, selectedTargetId]);

  useEffect(() => {
    if (fxQueue.length === 0) return;
    const ids: string[] = [];
    for (const ev of fxQueue) {
      spawnFxRef.current(ev);
      ids.push(ev.id);
    }
    useTableFxStore.getState().consumeFx(ids);
  }, [fxQueue]);

  return (
    <div
      ref={hostRef}
      className="relative h-full w-full min-h-[280px] overflow-hidden rounded-2xl border border-[#805031]/55 bg-[#17110F] shadow-[inset_0_0_40px_rgba(0,0,0,0.65)]"
      aria-label="Mesa principal de A Taverna"
    />
  );
}
