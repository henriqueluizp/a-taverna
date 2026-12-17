import { useEffect, useRef } from 'react';
import { Application, Container, Graphics, Sprite, Text, TextStyle } from 'pixi.js';
import type { PlayerId, PublicGameState, PublicPlayer } from '@taverna/shared';
import { CHARACTERS } from '@taverna/game-content';
import { PALETTE } from '@taverna/config';
import { getRegisteredTexture, preloadDefaultTavernAssets } from './textureRegistry.js';
import { useTableFxStore, type TableFxEvent } from '../animations/tableAnimations.js';

interface TavernTableCanvasProps {
  gameState: PublicGameState;
  selfId: PlayerId | null;
  reducedMotion: boolean;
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

function computeOpponentAnchorCoords(
  players: PublicPlayer[],
  selfId: PlayerId | null,
  width: number,
  height: number,
): Map<PlayerId, { x: number; y: number }> {
  const map = new Map<PlayerId, { x: number; y: number }>();
  const ordered = [...players].sort((a, b) => a.seat - b.seat);
  const selfIdx = selfId ? ordered.findIndex((p) => p.id === selfId) : -1;
  const opponents =
    selfIdx >= 0 ? [...ordered.slice(selfIdx + 1), ...ordered.slice(0, selfIdx)] : ordered;

  const count = opponents.length;
  if (count === 0) return map;

  const spanX = Math.min(width * 0.64, 780);
  const startX = width / 2 - spanX / 2;
  const baseY = height * 0.24;

  opponents.forEach((opp, idx) => {
    const t = count === 1 ? 0.5 : idx / (count - 1);
    const x = count === 1 ? width / 2 : startX + t * spanX;
    const archOffset = Math.abs(t - 0.5) * 2;
    const y = baseY + archOffset * 26;
    map.set(opp.id, { x, y });
  });

  return map;
}

export function TavernTableCanvas({ gameState, selfId, reducedMotion }: TavernTableCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<Application | null>(null);
  const activeAnimsRef = useRef<ActiveAnim[]>([]);
  const layersRef = useRef<{
    anim: Container;
    fx: Container;
    candleGlows: Graphics[];
    embers: EmberParticle[];
  } | null>(null);

  const propsRef = useRef({ gameState, selfId, reducedMotion });
  propsRef.current = { gameState, selfId, reducedMotion };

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
        backgroundAlpha: 0,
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
      app.canvas.style.pointerEvents = 'none';

      const fx = new Container();
      const anim = new Container();
      app.stage.addChild(fx, anim);

      // Brilho quente sutil sobre a lareira (esquerda) e vela (direita) do cenário
      const candleGlows: Graphics[] = [];
      const glowLeft = new Graphics();
      const glowRight = new Graphics();
      fx.addChild(glowLeft, glowRight);
      candleGlows.push(glowLeft, glowRight);

      const redrawGlows = () => {
        const w = app.screen.width;
        const h = app.screen.height;
        glowLeft.clear();
        glowLeft.circle(w * 0.08, h * 0.34, Math.min(w, h) * 0.14).fill({
          color: 0xffa63d,
          alpha: 0.09,
        });
        glowRight.clear();
        glowRight.circle(w * 0.91, h * 0.56, Math.min(w, h) * 0.1).fill({
          color: 0xffcf6e,
          alpha: 0.09,
        });
      };
      redrawGlows();

      // Brasas sutis flutuando no ambiente da taverna
      const embers: EmberParticle[] = [];
      for (let i = 0; i < 14; i += 1) {
        const g = new Graphics();
        g.circle(0, 0, 1.4 + (i % 3) * 0.6).fill({ color: 0xf7cf74, alpha: 0.65 });
        fx.addChild(g);
        embers.push({
          graphic: g,
          x: Math.random() * app.screen.width,
          y: Math.random() * app.screen.height,
          vy: 0.16 + Math.random() * 0.32,
          vx: (Math.random() - 0.5) * 0.18,
          alpha: 0.2 + Math.random() * 0.42,
          life: Math.random() * 200,
          maxLife: 180 + Math.random() * 140,
        });
      }

      layersRef.current = { anim, fx, candleGlows, embers };

      const getAnchorPoint = (who: PlayerId | 'treasury' | 'deck'): { x: number; y: number } => {
        const w = app.screen.width;
        const h = app.screen.height;
        const cx = w / 2;
        const cy = h * 0.52;
        if (who === 'treasury') return { x: cx + 48, y: cy };
        if (who === 'deck') return { x: cx - 48, y: cy };
        if (who === propsRef.current.selfId) return { x: cx, y: h - 76 };
        const anchors = computeOpponentAnchorCoords(
          propsRef.current.gameState.players,
          propsRef.current.selfId,
          w,
          h,
        );
        return anchors.get(who) ?? { x: cx, y: h * 0.24 };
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
        const cy = h * 0.5;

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
                spr.width = 30;
                spr.height = 42;
                node.addChild(spr);
              } else {
                const g = new Graphics();
                g.roundRect(-15, -21, 30, 42, 4)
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
                    deckPos.y + (pt.y - deckPos.y) * e - Math.sin(t * Math.PI) * 30,
                  );
                  node.rotation = (1 - e) * 0.55;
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
                spr.width = 22;
                spr.height = 22;
                node.addChild(spr);
              } else {
                const g = new Graphics();
                g.circle(0, 0, 9)
                  .fill(hexToNum(PALETTE.gold))
                  .stroke({ color: hexToNum(PALETTE.woodDark), width: 1.5 });
                node.addChild(g);
              }
              const jitterX = (i - (count - 1) / 2) * 12;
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
                    fromPt.y + (toPt.y - fromPt.y) * e - Math.sin(t * Math.PI) * 42,
                  );
                  node.scale.set(0.9 + Math.sin(t * Math.PI) * 0.28);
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
                spr.width = 28;
                spr.height = 38;
                node.addChild(spr);
              } else {
                const g = new Graphics();
                g.roundRect(-14, -19, 28, 38, 4).fill(hexToNum(PALETTE.arcaneBlue));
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
                    s.y + (ePt.y - s.y) * e + Math.sin(t * Math.PI) * 28 * sign,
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
              .moveTo(-34, -26)
              .lineTo(34, 26)
              .stroke({ color: 0xa1262f, width: 6, alpha: 0.95 })
              .moveTo(-30, -24)
              .lineTo(30, 24)
              .stroke({ color: 0xfce19d, width: 2.5, alpha: 0.92 });
            const ring = new Graphics();
            ring.circle(0, 0, 28).stroke({ color: 0xa1262f, width: 3.5 });
            node.addChild(ring, slash);
            addAnim({
              elapsed: 0,
              duration: 0.68,
              delay: 0,
              node,
              update: (t) => {
                const e = easeOutCubic(t);
                ring.scale.set(0.6 + e * 1.5);
                ring.alpha = 1 - t;
                slash.scale.set(0.5 + e * 0.85);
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
              spr.width = 48;
              spr.height = 48;
              node.addChild(spr);
            } else {
              const g = new Graphics();
              g.circle(0, 0, 24).stroke({ color: hexToNum(PALETTE.gold), width: 3.5 });
              node.addChild(g);
            }
            addAnim({
              elapsed: 0,
              duration: 0.85,
              delay: 0,
              node,
              update: (t) => {
                const e = easeOutCubic(t);
                node.scale.set(0.5 + e * 0.9);
                node.alpha = t < 0.7 ? 1 : (1 - t) / 0.3;
              },
            });
            break;
          }

          case 'challenge': {
            const node = new Container();
            node.position.set(cx, cy - 28);
            const badgeColor = ev.truthful ? 0x2a7a5c : 0x9b242d;
            const pill = new Graphics();
            pill
              .roundRect(-104, -22, 208, 44, 12)
              .fill({ color: 0x160c08, alpha: 0.95 })
              .stroke({ color: badgeColor, width: 2.5 });
            const txt = new Text({
              text: ev.truthful ? 'VERDADE COMPROVADA!' : 'BLEFE DESCOBERTO!',
              style: new TextStyle({
                fontFamily: 'Georgia, serif',
                fontSize: 13,
                fontWeight: 'bold',
                fill: ev.truthful ? '#B3E8C8' : '#F9B2B7',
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
                node.position.y = cy - 28 - t * 18;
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
              spr.width = 56;
              spr.height = 74;
              node.addChild(spr);
            } else {
              const g = new Graphics();
              g.roundRect(-28, -37, 56, 74, 6)
                .fill(hexToNum(CHARACTERS[ev.character].palette[0]))
                .stroke({ color: hexToNum(PALETTE.gold), width: 2 });
              node.addChild(g);
            }
            addAnim({
              elapsed: 0,
              duration: 1.15,
              delay: 0,
              node,
              update: (t) => {
                const e = easeOutCubic(Math.min(1, t * 2));
                node.scale.set(0.5 + e * 0.65);
                node.position.y = pt.y - t * 26;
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
            ring.circle(0, 0, 32).stroke({ color: 0xa1262f, width: 4 });
            const txt = new Text({
              text: 'ELIMINADO',
              style: new TextStyle({
                fontFamily: 'Georgia, serif',
                fontSize: 14,
                fontWeight: 'bold',
                fill: '#F9B2B7',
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
                txt.position.y = -t * 24;
                txt.alpha = t < 0.7 ? 1 : (1 - t) / 0.3;
              },
            });
            break;
          }

          case 'event': {
            const node = new Container();
            node.position.set(cx, cy);
            const wave = new Graphics();
            wave.circle(0, 0, 44).stroke({ color: hexToNum(PALETTE.gold), width: 3 });
            const txt = new Text({
              text: `EVENTO: ${ev.name.toUpperCase()}`,
              style: new TextStyle({
                fontFamily: 'Georgia, serif',
                fontSize: 14,
                fontWeight: 'bold',
                fill: '#F4D382',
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
                txt.position.y = -18 - t * 22;
                txt.alpha = t < 0.75 ? 1 : (1 - t) / 0.25;
              },
            });
            break;
          }

          case 'victory': {
            const coinTex = getRegisteredTexture('prop:coin');
            for (let i = 0; i < 16; i += 1) {
              const node = new Container();
              if (coinTex) {
                const spr = new Sprite(coinTex);
                spr.anchor.set(0.5);
                spr.width = 22;
                spr.height = 22;
                node.addChild(spr);
              } else {
                const g = new Graphics();
                g.circle(0, 0, 8).fill(hexToNum(PALETTE.gold));
                node.addChild(g);
              }
              const startX = cx + (Math.random() - 0.5) * Math.min(w * 0.75, 520);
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
      void preloadDefaultTavernAssets();

      let tickTime = 0;
      app.ticker.add((ticker) => {
        const dt = ticker.deltaMS / 1000;
        const layers = layersRef.current;
        if (!layers) return;

        // Atualiza animações de jogo ativas
        for (let i = activeAnimsRef.current.length - 1; i >= 0; i -= 1) {
          const item = activeAnimsRef.current[i]!;
          item.elapsed += dt;
          if (item.elapsed < item.delay) {
            item.node.visible = false;
            continue;
          }
          item.node.visible = true;
          const t = Math.min(1, (item.elapsed - item.delay) / item.duration);
          item.update(t);
          if (t >= 1) {
            layers.anim.removeChild(item.node);
            item.node.destroy({ children: true });
            activeAnimsRef.current.splice(i, 1);
          }
        }

        if (propsRef.current.reducedMotion) {
          for (const e of layers.embers) e.graphic.visible = false;
          for (const g of layers.candleGlows) g.alpha = 0.65;
          return;
        }

        tickTime += dt;
        layers.candleGlows.forEach((g, idx) => {
          g.alpha = 0.75 + Math.sin(tickTime * 3.1 + idx * 1.9) * 0.25;
        });

        for (const ember of layers.embers) {
          ember.graphic.visible = true;
          ember.life += ticker.deltaTime;
          ember.y -= ember.vy * ticker.deltaTime;
          ember.x += (ember.vx + Math.sin(tickTime * 1.4 + ember.life * 0.03) * 0.09) * ticker.deltaTime;
          if (ember.y < -10 || ember.life > ember.maxLife) {
            ember.y = app.screen.height + 6;
            ember.x = Math.random() * app.screen.width;
            ember.life = 0;
          }
          ember.graphic.position.set(ember.x, ember.y);
          ember.graphic.alpha = ember.alpha * (0.45 + 0.55 * Math.sin(ember.life * 0.04));
        }
      });

      const ro = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry || !appRef.current) return;
        const w = Math.max(320, Math.floor(entry.contentRect.width));
        const h = Math.max(260, Math.floor(entry.contentRect.height));
        appRef.current.renderer.resize(w, h);
        redrawGlows();
      });
      ro.observe(host);

      return () => {
        ro.disconnect();
      };
    };

    let cleanupResize: (() => void) | undefined;
    void setup().then((fn) => {
      cleanupResize = fn;
    });

    return () => {
      destroyed = true;
      cleanupResize?.();
      activeAnimsRef.current = [];
      if (appRef.current) {
        appRef.current.destroy(true, { children: true });
        appRef.current = null;
      }
      layersRef.current = null;
    };
  }, []);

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
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-hidden"
    />
  );
}
