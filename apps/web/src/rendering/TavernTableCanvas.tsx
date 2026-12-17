import { useEffect, useRef } from 'react';
import { Application, Container, Graphics, Sprite, Text, TextStyle } from 'pixi.js';
import type { PlayerId, PublicGameState } from '@taverna/shared';
import { CHARACTERS } from '@taverna/game-content';
import { PALETTE } from '@taverna/config';
import { getRegisteredTexture, preloadDefaultTavernAssets } from './textureRegistry.js';
import { spawnCharacterSignatureFx } from './characterSignatureFx.js';
import { useTableFxStore, type TableFxEvent } from '../animations/tableAnimations.js';

export interface SeatRefItem {
  id: PlayerId;
  seat: number;
}

interface TavernTableCanvasProps {
  gameState?: PublicGameState;
  seats?: SeatRefItem[];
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
  fromLeftHearth: boolean;
}

interface ActiveAnim {
  elapsed: number;
  duration: number;
  delay: number;
  node: Container;
  update: (t: number) => void;
}

interface Point {
  x: number;
  y: number;
}

function hexToNum(hex: string): number {
  return Number.parseInt(hex.replace('#', ''), 16);
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function quadBezier(p0: Point, p1: Point, p2: Point, t: number): Point {
  const inv = 1 - t;
  return {
    x: inv * inv * p0.x + 2 * inv * t * p1.x + t * t * p2.x,
    y: inv * inv * p0.y + 2 * inv * t * p1.y + t * t * p2.y,
  };
}

function computeOpponentAnchorCoords(
  players: SeatRefItem[],
  selfId: PlayerId | null,
  width: number,
  height: number,
): Map<PlayerId, Point> {
  const map = new Map<PlayerId, Point>();
  const ordered = [...players].sort((a, b) => a.seat - b.seat);
  const selfIdx = selfId ? ordered.findIndex((p) => p.id === selfId) : -1;
  const opponents =
    selfIdx >= 0 ? [...ordered.slice(selfIdx + 1), ...ordered.slice(0, selfIdx)] : ordered;

  const count = opponents.length;
  if (count === 0) return map;

  const spanX = Math.min(width * 0.64, 780);
  const startX = width / 2 - spanX / 2;
  const baseY = height * 0.22;

  opponents.forEach((opp, idx) => {
    const t = count === 1 ? 0.5 : idx / (count - 1);
    const x = count === 1 ? width / 2 : startX + t * spanX;
    const archOffset = Math.abs(t - 0.5) * 2;
    const y = baseY + archOffset * 26;
    map.set(opp.id, { x, y });
  });

  return map;
}

function resolveEventTheme(name: string): { primary: number; secondary: number; text: string } {
  const lower = name.toLowerCase();
  if (lower.includes('tempestade') || lower.includes('neblina') || lower.includes('arcano')) {
    return { primary: 0x5aa8e6, secondary: 0xbfe2ff, text: '#C9E8FF' };
  }
  if (lower.includes('taxa') || lower.includes('guarda') || lower.includes('emboscada') || lower.includes('sangue')) {
    return { primary: 0xc93b44, secondary: 0xf4b266, text: '#FFD4B8' };
  }
  return { primary: 0xf4d382, secondary: 0xffa63d, text: '#FCE6A4' };
}

export function TavernTableCanvas({
  gameState,
  seats,
  selfId,
  reducedMotion,
}: TavernTableCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<Application | null>(null);
  const activeAnimsRef = useRef<ActiveAnim[]>([]);
  const layersRef = useRef<{
    anim: Container;
    fx: Container;
    hearthOuter: Graphics;
    hearthCore: Graphics;
    candleLeft: Graphics;
    candleRight: Graphics;
    embers: EmberParticle[];
  } | null>(null);

  const resolvedSeats: SeatRefItem[] = seats ?? gameState?.players ?? [];
  const propsRef = useRef({ seats: resolvedSeats, selfId, reducedMotion });
  propsRef.current = { seats: resolvedSeats, selfId, reducedMotion };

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

      // Luz quente viva da lareira (esquerda) e velas laterais
      const hearthOuter = new Graphics();
      const hearthCore = new Graphics();
      const candleLeft = new Graphics();
      const candleRight = new Graphics();
      fx.addChild(hearthOuter, hearthCore, candleLeft, candleRight);

      const redrawGlows = () => {
        const w = app.screen.width;
        const h = app.screen.height;
        const unit = Math.min(w, h);

        hearthOuter.clear();
        hearthOuter.circle(w * 0.06, h * 0.36, unit * 0.22).fill({
          color: 0xff8826,
          alpha: 0.09,
        });

        hearthCore.clear();
        hearthCore.circle(w * 0.07, h * 0.37, unit * 0.11).fill({
          color: 0xffc864,
          alpha: 0.11,
        });

        candleLeft.clear();
        candleLeft.circle(w * 0.16, h * 0.62, unit * 0.085).fill({
          color: 0xffcf6e,
          alpha: 0.075,
        });

        candleRight.clear();
        candleRight.circle(w * 0.92, h * 0.52, unit * 0.12).fill({
          color: 0xffc45c,
          alpha: 0.095,
        });
      };
      redrawGlows();

      // Brasas lentas subindo da lareira e do ambiente da taverna
      const embers: EmberParticle[] = [];
      for (let i = 0; i < 18; i += 1) {
        const fromLeftHearth = i < 8;
        const g = new Graphics();
        const radius = fromLeftHearth ? 1.5 + (i % 3) * 0.65 : 1.2 + (i % 3) * 0.5;
        const color = i % 3 === 0 ? 0xff9f40 : 0xf9d884;
        g.circle(0, 0, radius).fill({ color, alpha: 0.72 });
        fx.addChild(g);
        embers.push({
          graphic: g,
          x: fromLeftHearth ? Math.random() * app.screen.width * 0.28 : Math.random() * app.screen.width,
          y: Math.random() * app.screen.height,
          vy: 0.18 + Math.random() * 0.36,
          vx: fromLeftHearth ? 0.08 + Math.random() * 0.18 : (Math.random() - 0.5) * 0.18,
          alpha: 0.24 + Math.random() * 0.45,
          life: Math.random() * 200,
          maxLife: 170 + Math.random() * 160,
          fromLeftHearth,
        });
      }

      layersRef.current = {
        anim,
        fx,
        hearthOuter,
        hearthCore,
        candleLeft,
        candleRight,
        embers,
      };

      const findDomAnchor = (key: string): Point | null => {
        const root = host.parentElement;
        if (!root) return null;
        const hostRect = host.getBoundingClientRect();
        if (hostRect.width <= 0 || hostRect.height <= 0) return null;
        const nodes = root.querySelectorAll<HTMLElement>('[data-seat-anchor]');
        for (const el of nodes) {
          if (el.dataset.seatAnchor === key) {
            const r = el.getBoundingClientRect();
            if (r.width === 0 && r.height === 0) continue;
            const x = Math.max(24, Math.min(app.screen.width - 24, r.left + r.width / 2 - hostRect.left));
            const y = Math.max(24, Math.min(app.screen.height - 24, r.top + r.height / 2 - hostRect.top));
            return { x, y };
          }
        }
        return null;
      };

      const getAnchorPoint = (who: PlayerId | 'treasury' | 'deck' | 'center'): Point => {
        const w = app.screen.width;
        const h = app.screen.height;
        const cx = w / 2;
        const cy = h * 0.5;

        if (who === 'center') {
          return findDomAnchor('center') ?? { x: cx, y: cy };
        }
        if (who === 'treasury') {
          const centerPt = findDomAnchor('center') ?? { x: cx, y: cy };
          return { x: centerPt.x + 54, y: centerPt.y };
        }
        if (who === 'deck') {
          const centerPt = findDomAnchor('center') ?? { x: cx, y: cy };
          return { x: centerPt.x - 54, y: centerPt.y };
        }

        const domPt = findDomAnchor(who);
        if (domPt) return domPt;

        if (who === propsRef.current.selfId) {
          return findDomAnchor('self') ?? { x: cx, y: h - 92 };
        }

        const anchors = computeOpponentAnchorCoords(
          propsRef.current.seats,
          propsRef.current.selfId,
          w,
          h,
        );
        return anchors.get(who) ?? { x: cx, y: h * 0.22 };
      };

      const addAnim = (item: ActiveAnim) => {
        const layers = layersRef.current;
        if (!layers) return;
        layers.anim.addChild(item.node);
        activeAnimsRef.current.push(item);
      };

      const spawnSparkBurst = (
        origin: Point,
        count: number,
        colors: number[],
        speedRange: [number, number],
        duration = 0.55,
        delay = 0,
      ) => {
        for (let i = 0; i < count; i += 1) {
          const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
          const dist = speedRange[0] + Math.random() * (speedRange[1] - speedRange[0]);
          const color = colors[i % colors.length] ?? 0xf6d884;
          const size = 2.2 + Math.random() * 2.4;

          const node = new Container();
          const g = new Graphics();
          g.rect(-size / 2, -size / 2, size, size).fill({ color, alpha: 1 });
          node.addChild(g);
          node.position.set(origin.x, origin.y);

          const dx = Math.cos(angle) * dist;
          const dy = Math.sin(angle) * dist;
          const spin = (Math.random() - 0.5) * 10;

          addAnim({
            elapsed: 0,
            duration: duration * (0.8 + Math.random() * 0.4),
            delay,
            node,
            update: (t) => {
              const e = easeOutCubic(t);
              node.position.set(origin.x + dx * e, origin.y + dy * e + t * t * 18);
              node.rotation = t * spin;
              node.scale.set(1 - t * 0.65);
              node.alpha = t < 0.65 ? 1 : (1 - t) / 0.35;
            },
          });
        }
      };

      const spawnFloatingBadge = (
        pt: Point,
        label: string,
        fillHex: string,
        borderColor: number,
        delay = 0.2,
      ) => {
        const node = new Container();
        const txt = new Text({
          text: label,
          style: new TextStyle({
            fontFamily: 'Georgia, serif',
            fontSize: 15,
            fontWeight: 'bold',
            fill: fillHex,
            stroke: { color: '#140A06', width: 3.5 },
            dropShadow: {
              color: '#000000',
              alpha: 0.8,
              blur: 4,
              distance: 2,
            },
          }),
        });
        txt.anchor.set(0.5);

        const padX = 10;
        const padY = 4;
        const pillW = Math.max(58, txt.width + padX * 2);
        const pillH = txt.height + padY * 2;
        const bg = new Graphics();
        bg.roundRect(-pillW / 2, -pillH / 2, pillW, pillH, 9)
          .fill({ color: 0x160b07, alpha: 0.92 })
          .stroke({ color: borderColor, width: 1.8 });

        node.addChild(bg, txt);
        node.position.set(pt.x, pt.y - 16);

        addAnim({
          elapsed: 0,
          duration: 1.15,
          delay,
          node,
          update: (t) => {
            const pop = t < 0.2 ? 0.65 + easeOutBack(t / 0.2) * 0.35 : 1;
            node.scale.set(pop);
            node.position.y = pt.y - 16 - easeOutCubic(t) * 44;
            node.alpha = t < 0.68 ? 1 : (1 - t) / 0.32;
          },
        });
      };

      const spawnVictoryCoinDrop = (count: number, stagger = 0.06) => {
        const w = app.screen.width;
        const h = app.screen.height;
        const coinTex = getRegisteredTexture('prop:coin');

        for (let i = 0; i < count; i += 1) {
          const isCoin = i % 3 !== 2;
          const node = new Container();

          if (isCoin) {
            if (coinTex) {
              const spr = new Sprite(coinTex);
              spr.anchor.set(0.5);
              spr.width = 20 + (i % 3) * 3;
              spr.height = 20 + (i % 3) * 3;
              node.addChild(spr);
            } else {
              const g = new Graphics();
              g.circle(0, 0, 8)
                .fill(hexToNum(PALETTE.gold))
                .stroke({ color: 0x5c3710, width: 1.5 });
              node.addChild(g);
            }
          } else {
            const spark = new Graphics();
            spark.rect(-3, -3, 6, 6).fill({ color: i % 2 === 0 ? 0xfce598 : 0xff9f40, alpha: 0.95 });
            node.addChild(spark);
          }

          const startX = w * 0.08 + Math.random() * (w * 0.84);
          const driftX = (Math.random() - 0.5) * 90;
          const spinSpeed = (Math.random() > 0.5 ? 1 : -1) * (4 + Math.random() * 4);

          addAnim({
            elapsed: 0,
            duration: 1.7 + Math.random() * 0.8,
            delay: i * stagger,
            node,
            update: (t) => {
              node.position.set(
                startX + driftX * t + Math.sin(t * Math.PI * 3) * 14,
                -24 + (h + 48) * t,
              );
              node.rotation = t * spinSpeed;
              node.scale.x = isCoin ? 0.55 + Math.abs(Math.cos(t * 7)) * 0.45 : 1 - t * 0.4;
              node.alpha = t < 0.82 ? 1 : (1 - t) / 0.18;
            },
          });
        }
      };

      const spawnFx = (ev: TableFxEvent) => {
        const layers = layersRef.current;
        if (!layers) return;

        if (ev.kind === 'character_signature') {
          spawnCharacterSignatureFx(
            {
              getAnchorPoint,
              addAnim,
              spawnSparkBurst,
              triggerShake: (intensity) => useTableFxStore.getState().triggerShake(intensity),
              reducedMotion: propsRef.current.reducedMotion,
            },
            ev.characterId,
            ev.actorId,
            ev.targetId,
          );
          return;
        }

        if (propsRef.current.reducedMotion) return;

        const w = app.screen.width;
        const h = app.screen.height;
        const centerPt = getAnchorPoint('center');
        const cx = centerPt.x;
        const cy = centerPt.y;

        switch (ev.kind) {
          case 'deal': {
            const deckPos = getAnchorPoint('deck');
            const backTex = getRegisteredTexture('card:back');
            const seatsList = propsRef.current.seats;
            const rounds = 3;
            let seq = 0;

            for (let r = 0; r < rounds; r += 1) {
              seatsList.forEach((seatItem) => {
                const targetPt = getAnchorPoint(seatItem.id);
                const node = new Container();
                if (backTex) {
                  const spr = new Sprite(backTex);
                  spr.anchor.set(0.5);
                  spr.width = 32;
                  spr.height = 44;
                  node.addChild(spr);
                } else {
                  const g = new Graphics();
                  g.roundRect(-16, -22, 32, 44, 4)
                    .fill(hexToNum(PALETTE.woodLight))
                    .stroke({ color: hexToNum(PALETTE.gold), width: 1.8 });
                  node.addChild(g);
                }
                const ctrlPt: Point = {
                  x: (deckPos.x + targetPt.x) / 2 + (r - 1) * 26,
                  y: Math.min(deckPos.y, targetPt.y) - 48 - r * 10,
                };
                const targetOffsetX = (r - 1) * 14;
                const finalPt: Point = { x: targetPt.x + targetOffsetX, y: targetPt.y };
                const spinDir = targetPt.x >= deckPos.x ? 1 : -1;

                node.position.set(deckPos.x, deckPos.y);
                const delay = seq * 0.045;
                seq += 1;

                addAnim({
                  elapsed: 0,
                  duration: 0.44,
                  delay,
                  node,
                  update: (t) => {
                    const e = easeOutCubic(t);
                    const pos = quadBezier(deckPos, ctrlPt, finalPt, e);
                    node.position.set(pos.x, pos.y);
                    node.rotation = (1 - e) * 0.85 * spinDir + (r - 1) * 0.08 * e;
                    node.scale.set(0.75 + Math.sin(t * Math.PI) * 0.35);
                    node.alpha = t < 0.84 ? 1 : (1 - t) / 0.16;
                  },
                });
              });
            }
            break;
          }

          case 'coin_transfer': {
            const fromPt = getAnchorPoint(ev.from);
            const toPt = getAnchorPoint(ev.to);
            const coinTex = getRegisteredTexture('prop:coin');
            const count = Math.min(6, Math.max(1, ev.amount));

            for (let i = 0; i < count; i += 1) {
              const spread = (i - (count - 1) / 2) * 24;
              const midPt: Point = {
                x: (fromPt.x + toPt.x) / 2 + spread,
                y: Math.min(fromPt.y, toPt.y) - 62 - Math.abs(spread) * 0.35,
              };

              const node = new Container();
              const halo = new Graphics();
              halo.circle(0, 0, 14).fill({ color: 0xfce19d, alpha: 0.28 });
              node.addChild(halo);

              if (coinTex) {
                const spr = new Sprite(coinTex);
                spr.anchor.set(0.5);
                spr.width = 24;
                spr.height = 24;
                node.addChild(spr);
              } else {
                const g = new Graphics();
                g.circle(0, 0, 10)
                  .fill(hexToNum(PALETTE.gold))
                  .stroke({ color: hexToNum(PALETTE.woodDark), width: 1.8 });
                node.addChild(g);
              }

              node.position.set(fromPt.x, fromPt.y);
              const delay = i * 0.065;

              addAnim({
                elapsed: 0,
                duration: 0.56,
                delay,
                node,
                update: (t) => {
                  const e = easeOutCubic(t);
                  const pos = quadBezier(fromPt, midPt, toPt, e);
                  node.position.set(pos.x, pos.y);
                  node.scale.set(0.85 + Math.sin(t * Math.PI) * 0.35);
                  node.rotation = t * 5.2;
                  node.alpha = t < 0.86 ? 1 : (1 - t) / 0.14;
                },
              });

              // Faíscas de rastro dourado ao longo da curva Bézier
              [0.3, 0.55, 0.78].forEach((sampleT) => {
                const sparkPt = quadBezier(fromPt, midPt, toPt, sampleT);
                const trail = new Container();
                const dot = new Graphics();
                dot.rect(-2, -2, 4, 4).fill({ color: 0xfce598, alpha: 0.9 });
                trail.addChild(dot);
                trail.position.set(sparkPt.x, sparkPt.y);
                addAnim({
                  elapsed: 0,
                  duration: 0.28,
                  delay: delay + sampleT * 0.42,
                  node: trail,
                  update: (st) => {
                    trail.position.y = sparkPt.y - st * 12;
                    trail.scale.set(1 - st * 0.7);
                    trail.alpha = 1 - st;
                  },
                });
              });
            }

            // Brilho de chegada e badges numéricos flutuantes (+3 ouro / -2 ouro)
            spawnSparkBurst(toPt, 8, [0xfce598, 0xe8b85c, 0xffa63d], [18, 42], 0.42, 0.42);
            if (ev.to !== 'treasury') {
              spawnFloatingBadge(toPt, `+${ev.amount} ouro`, '#FCE598', 0xe8b85c, 0.34);
            }
            if (ev.from !== 'treasury') {
              spawnFloatingBadge(fromPt, `-${ev.amount} ouro`, '#F9A8AD', 0xb33840, 0.08);
            }
            break;
          }

          case 'card_swap': {
            const pA = getAnchorPoint(ev.actor);
            const pB = ev.target ? getAnchorPoint(ev.target) : getAnchorPoint('deck');
            const backTex = getRegisteredTexture('card:back');
            const pairs: Array<[Point, Point, number]> = [
              [pA, pB, 1],
              [pB, pA, -1],
            ];

            pairs.forEach(([start, end, dir]) => {
              const ctrl: Point = {
                x: (start.x + end.x) / 2 + dir * 56,
                y: (start.y + end.y) / 2 - 42 * dir,
              };
              const node = new Container();
              const aura = new Graphics();
              aura.roundRect(-18, -24, 36, 48, 6).fill({ color: 0x5aa8e6, alpha: 0.26 });
              node.addChild(aura);

              if (backTex) {
                const spr = new Sprite(backTex);
                spr.anchor.set(0.5);
                spr.width = 30;
                spr.height = 42;
                node.addChild(spr);
              } else {
                const g = new Graphics();
                g.roundRect(-15, -21, 30, 42, 4)
                  .fill(hexToNum(PALETTE.arcaneBlue))
                  .stroke({ color: hexToNum(PALETTE.gold), width: 1.5 });
                node.addChild(g);
              }

              addAnim({
                elapsed: 0,
                duration: 0.68,
                delay: 0,
                node,
                update: (t) => {
                  const e = easeOutCubic(t);
                  const pos = quadBezier(start, ctrl, end, e);
                  node.position.set(pos.x, pos.y);
                  node.rotation = t * Math.PI * 1.5 * dir;
                  node.scale.set(0.85 + Math.sin(t * Math.PI) * 0.3);
                  node.alpha = t < 0.85 ? 1 : (1 - t) / 0.15;
                },
              });

              [0.25, 0.5, 0.75].forEach((sampleT) => {
                const sp = quadBezier(start, ctrl, end, sampleT);
                spawnSparkBurst(sp, 3, [0x7ab0df, 0xf6d884], [8, 22], 0.3, sampleT * 0.45);
              });
            });
            break;
          }

          case 'attack': {
            const actorPt = getAnchorPoint(ev.actor);
            const targetPt = getAnchorPoint(ev.target);
            const dx = targetPt.x - actorPt.x;
            const dy = targetPt.y - actorPt.y;
            const angle = Math.atan2(dy, dx);

            // 1) Projétil / corte luminoso cruzando do atacante ao alvo
            const bolt = new Container();
            const beam = new Graphics();
            beam
              .moveTo(-42, 0)
              .lineTo(18, 0)
              .stroke({ color: 0xa1262f, width: 10, alpha: 0.92 })
              .moveTo(-34, 0)
              .lineTo(22, 0)
              .stroke({ color: 0xfce19d, width: 3.5, alpha: 0.98 });
            bolt.addChild(beam);
            bolt.rotation = angle;
            bolt.position.set(actorPt.x, actorPt.y);

            addAnim({
              elapsed: 0,
              duration: 0.24,
              delay: 0,
              node: bolt,
              update: (t) => {
                const e = easeOutCubic(t);
                bolt.position.set(actorPt.x + dx * e, actorPt.y + dy * e);
                bolt.alpha = t < 0.85 ? 1 : (1 - t) / 0.15;
              },
            });

            // 2) Flash + duplo corte diagonal + onda de choque no alvo
            const impact = new Container();
            impact.position.set(targetPt.x, targetPt.y);

            const flash = new Graphics();
            flash.circle(0, 0, 38).fill({ color: 0xfce19d, alpha: 0.75 });

            const slash = new Graphics();
            slash
              .moveTo(-42, -32)
              .lineTo(42, 32)
              .stroke({ color: 0xa1262f, width: 8, alpha: 0.96 })
              .moveTo(-36, -28)
              .lineTo(36, 28)
              .stroke({ color: 0xfce19d, width: 3, alpha: 0.98 })
              .moveTo(28, -32)
              .lineTo(-28, 32)
              .stroke({ color: 0xa1262f, width: 5, alpha: 0.85 });

            const ring = new Graphics();
            ring.circle(0, 0, 30).stroke({ color: 0xd9434e, width: 4 });

            impact.addChild(flash, ring, slash);

            addAnim({
              elapsed: 0,
              duration: 0.65,
              delay: 0.2,
              node: impact,
              update: (t) => {
                const e = easeOutCubic(t);
                flash.scale.set(0.5 + e * 1.3);
                flash.alpha = Math.max(0, 1 - t * 3.2);
                ring.scale.set(0.55 + e * 1.9);
                ring.alpha = 1 - t;
                slash.scale.set(0.55 + easeOutBack(Math.min(1, t * 2.2)) * 0.65);
                slash.alpha = t < 0.55 ? 1 : (1 - t) / 0.45;
              },
            });

            spawnSparkBurst(targetPt, 14, [0xfce19d, 0xd9434e, 0xff8c42], [28, 86], 0.55, 0.21);
            useTableFxStore.getState().triggerShake('heavy');
            break;
          }

          case 'block': {
            const blockerPt = getAnchorPoint(ev.blocker);
            const node = new Container();
            node.position.set(blockerPt.x, blockerPt.y);

            const ringColor = ev.succeeded ? 0x5aa8e6 : 0xb33840;
            const outerRing = new Graphics();
            outerRing.circle(0, 0, 34).stroke({ color: ringColor, width: 3.5 });
            const innerRing = new Graphics();
            innerRing
              .circle(0, 0, 26)
              .fill({ color: ringColor, alpha: 0.22 })
              .stroke({ color: 0xf6d884, width: 2.2 });

            node.addChild(outerRing, innerRing);

            const shieldTex = getRegisteredTexture('prop:shield');
            if (shieldTex) {
              const spr = new Sprite(shieldTex);
              spr.anchor.set(0.5);
              spr.width = 54;
              spr.height = 54;
              node.addChild(spr);
            } else {
              const g = new Graphics();
              g.circle(0, 0, 24)
                .fill({ color: 0x1e3e5c, alpha: 0.85 })
                .stroke({ color: hexToNum(PALETTE.gold), width: 3.5 });
              node.addChild(g);
            }

            addAnim({
              elapsed: 0,
              duration: 0.95,
              delay: 0,
              node,
              update: (t) => {
                const pop = t < 0.25 ? 0.45 + easeOutBack(t / 0.25) * 0.65 : 1.1;
                node.scale.set(pop);
                outerRing.scale.set(0.75 + easeOutCubic(t) * 1.45);
                outerRing.alpha = 1 - t;
                node.alpha = t < 0.72 ? 1 : (1 - t) / 0.28;
              },
            });

            spawnSparkBurst(
              blockerPt,
              10,
              ev.succeeded ? [0x7ab0df, 0xf6d884, 0xd4ecff] : [0xd9434e, 0xf6d884],
              [22, 62],
              0.52,
              0.08,
            );
            spawnFloatingBadge(
              blockerPt,
              ev.succeeded ? 'BLOQUEADO!' : 'BLOQUEIO QUEBRADO',
              ev.succeeded ? '#C9E8FF' : '#F9B2B7',
              ringColor,
              0.12,
            );
            break;
          }

          case 'challenge': {
            const pChallenger = getAnchorPoint(ev.challenger);
            const pChallenged = getAnchorPoint(ev.challenged);

            // 1) Arco/feixe de faíscas entre desafiante e desafiado
            const arcNode = new Container();
            const arcLine = new Graphics();
            const midArc: Point = {
              x: (pChallenger.x + pChallenged.x) / 2,
              y: (pChallenger.y + pChallenged.y) / 2 - 36,
            };
            arcLine
              .moveTo(pChallenger.x, pChallenger.y)
              .quadraticCurveTo(midArc.x, midArc.y, pChallenged.x, pChallenged.y)
              .stroke({ color: 0xfce19d, width: 4, alpha: 0.95 })
              .moveTo(pChallenger.x, pChallenger.y)
              .quadraticCurveTo(midArc.x, midArc.y, pChallenged.x, pChallenged.y)
              .stroke({ color: ev.truthful ? 0x3fa378 : 0xd9434e, width: 8, alpha: 0.45 });
            arcNode.addChild(arcLine);

            addAnim({
              elapsed: 0,
              duration: 0.48,
              delay: 0,
              node: arcNode,
              update: (t) => {
                arcNode.alpha = t < 0.3 ? t / 0.3 : 1 - (t - 0.3) / 0.7;
              },
            });

            [0.2, 0.5, 0.8].forEach((sampleT, idx) => {
              const sp = quadBezier(pChallenger, midArc, pChallenged, sampleT);
              spawnSparkBurst(
                sp,
                5,
                [0xfce19d, ev.truthful ? 0x52c493 : 0xe04854],
                [14, 38],
                0.38,
                idx * 0.06,
              );
            });

            // 2) Selo dramático animado no centro
            const seal = new Container();
            seal.position.set(cx, cy - 26);

            const accentColor = ev.truthful ? 0x2f8f68 : 0xb32833;
            const glowColor = ev.truthful ? 0x62d4a4 : 0xf46b75;
            const aura = new Graphics();
            aura.circle(0, 0, 62).stroke({ color: glowColor, width: 3.5 });

            const pill = new Graphics();
            pill
              .roundRect(-132, -28, 264, 56, 14)
              .fill({ color: 0x160c08, alpha: 0.96 })
              .stroke({ color: accentColor, width: 3 })
              .roundRect(-126, -22, 252, 44, 10)
              .stroke({ color: 0xf4d382, width: 1.2, alpha: 0.75 });

            const txt = new Text({
              text: ev.truthful ? 'CARTA COMPROVADA!' : 'BLEFE DESCOBERTO!',
              style: new TextStyle({
                fontFamily: 'Georgia, serif',
                fontSize: 16,
                fontWeight: 'bold',
                letterSpacing: 1,
                fill: ev.truthful ? '#B8F2D4' : '#FFD0D4',
                dropShadow: { color: '#000000', alpha: 0.85, blur: 4, distance: 2 },
              }),
            });
            txt.anchor.set(0.5);
            seal.addChild(aura, pill, txt);

            addAnim({
              elapsed: 0,
              duration: 1.65,
              delay: 0.22,
              node: seal,
              update: (t) => {
                const pop = t < 0.18 ? 0.5 + easeOutBack(t / 0.18) * 0.58 : 1.04;
                seal.scale.set(pop);
                aura.scale.set(0.65 + easeOutCubic(t) * 1.9);
                aura.alpha = Math.max(0, 0.85 - t * 1.2);
                seal.position.y = cy - 26 - t * 16;
                seal.alpha = t < 0.76 ? 1 : (1 - t) / 0.24;
              },
            });

            spawnSparkBurst(
              { x: cx, y: cy - 26 },
              ev.truthful ? 14 : 18,
              ev.truthful ? [0x62d4a4, 0xf6d884, 0xffffff] : [0xd9434e, 0xf6d884, 0xff8c42],
              [34, 110],
              0.68,
              0.25,
            );

            if (!ev.truthful) {
              useTableFxStore.getState().triggerShake('heavy');
            }
            break;
          }

          case 'card_reveal': {
            const pt = getAnchorPoint(ev.playerId);
            const node = new Container();
            node.position.set(pt.x, pt.y);

            const ring = new Graphics();
            ring.circle(0, 0, 36).stroke({ color: 0xf4d382, width: 2.5 });
            node.addChild(ring);

            const backNode = new Container();
            const backTex = getRegisteredTexture('card:back');
            if (backTex) {
              const bSpr = new Sprite(backTex);
              bSpr.anchor.set(0.5);
              bSpr.width = 58;
              bSpr.height = 78;
              backNode.addChild(bSpr);
            } else {
              const bg = new Graphics();
              bg.roundRect(-29, -39, 58, 78, 6)
                .fill(hexToNum(PALETTE.woodLight))
                .stroke({ color: hexToNum(PALETTE.gold), width: 2 });
              backNode.addChild(bg);
            }

            const frontNode = new Container();
            const charTex = getRegisteredTexture(`character:${ev.character}`);
            if (charTex) {
              const fSpr = new Sprite(charTex);
              fSpr.anchor.set(0.5);
              fSpr.width = 58;
              fSpr.height = 78;
              frontNode.addChild(fSpr);
            } else {
              const fg = new Graphics();
              fg.roundRect(-29, -39, 58, 78, 6)
                .fill(hexToNum(CHARACTERS[ev.character].palette[0]))
                .stroke({ color: hexToNum(PALETTE.gold), width: 2 });
              frontNode.addChild(fg);
            }
            frontNode.visible = false;
            node.addChild(backNode, frontNode);

            addAnim({
              elapsed: 0,
              duration: 1.25,
              delay: 0,
              node,
              update: (t) => {
                // Flip 3D simulado em 0 -> 0.35
                if (t < 0.35) {
                  const flipT = t / 0.35;
                  const scaleX = Math.abs(Math.cos(flipT * Math.PI));
                  backNode.visible = flipT < 0.5;
                  frontNode.visible = flipT >= 0.5;
                  backNode.scale.x = scaleX;
                  frontNode.scale.x = scaleX;
                } else {
                  backNode.visible = false;
                  frontNode.visible = true;
                  frontNode.scale.x = 1;
                }
                const lift = easeOutCubic(Math.min(1, t * 1.6));
                node.scale.set(0.65 + lift * 0.45);
                node.position.y = pt.y - t * 30;
                ring.scale.set(0.7 + easeOutCubic(t) * 1.4);
                ring.alpha = Math.max(0, 0.9 - t * 1.3);
                node.alpha = t < 0.74 ? 1 : (1 - t) / 0.26;
              },
            });

            spawnSparkBurst(pt, 10, [0xf6d884, 0xd9434e], [20, 56], 0.5, 0.16);
            break;
          }

          case 'elimination': {
            const pt = getAnchorPoint(ev.playerId);
            const node = new Container();
            node.position.set(pt.x, pt.y);

            const shock1 = new Graphics();
            shock1.circle(0, 0, 34).stroke({ color: 0xb32833, width: 5 });
            const shock2 = new Graphics();
            shock2.circle(0, 0, 22).stroke({ color: 0xf4d382, width: 2.5 });

            const badge = new Graphics();
            badge
              .roundRect(-64, -18, 128, 36, 9)
              .fill({ color: 0x24090c, alpha: 0.95 })
              .stroke({ color: 0xd9434e, width: 2.2 });

            const txt = new Text({
              text: 'ELIMINADO',
              style: new TextStyle({
                fontFamily: 'Georgia, serif',
                fontSize: 15,
                fontWeight: 'bold',
                letterSpacing: 1.5,
                fill: '#FFD0D4',
              }),
            });
            txt.anchor.set(0.5);
            node.addChild(shock1, shock2, badge, txt);

            addAnim({
              elapsed: 0,
              duration: 1.5,
              delay: 0,
              node,
              update: (t) => {
                const e = easeOutCubic(t);
                shock1.scale.set(0.6 + e * 2.1);
                shock1.alpha = 1 - t;
                shock2.scale.set(0.5 + e * 1.6);
                shock2.alpha = Math.max(0, 1 - t * 1.3);
                const pop = t < 0.2 ? 0.6 + easeOutBack(t / 0.2) * 0.45 : 1;
                badge.scale.set(pop);
                txt.scale.set(pop);
                badge.position.y = -t * 28;
                txt.position.y = -t * 28;
                const fade = t < 0.72 ? 1 : (1 - t) / 0.28;
                badge.alpha = fade;
                txt.alpha = fade;
              },
            });

            // Explosão de brasas sombrias e vermelhas
            spawnSparkBurst(pt, 18, [0x2a0f12, 0xa1262f, 0xff7b3b, 0xf6d884], [28, 96], 0.72, 0.04);
            useTableFxStore.getState().triggerShake('heavy');
            break;
          }

          case 'event': {
            const theme = resolveEventTheme(ev.name);
            const node = new Container();
            node.position.set(cx, cy);

            // Pulso de luz temático percorrendo toda a mesa
            const wave = new Graphics();
            wave
              .circle(0, 0, 60)
              .stroke({ color: theme.primary, width: 5, alpha: 0.9 })
              .circle(0, 0, 48)
              .fill({ color: theme.primary, alpha: 0.14 });

            const pill = new Graphics();
            pill
              .roundRect(-146, -24, 292, 48, 12)
              .fill({ color: 0x160c08, alpha: 0.94 })
              .stroke({ color: theme.primary, width: 2.5 });

            const txt = new Text({
              text: `EVENTO: ${ev.name.toUpperCase()}`,
              style: new TextStyle({
                fontFamily: 'Georgia, serif',
                fontSize: 14,
                fontWeight: 'bold',
                letterSpacing: 0.8,
                fill: theme.text,
              }),
            });
            txt.anchor.set(0.5);
            node.addChild(wave, pill, txt);

            addAnim({
              elapsed: 0,
              duration: 1.75,
              delay: 0,
              node,
              update: (t) => {
                wave.scale.set(0.5 + easeOutCubic(t) * 6.5);
                wave.alpha = Math.max(0, 1 - t * 1.15);
                const pop = t < 0.18 ? 0.75 + easeOutBack(t / 0.18) * 0.25 : 1;
                pill.scale.set(pop);
                txt.scale.set(pop);
                pill.position.y = -18 - t * 22;
                txt.position.y = -18 - t * 22;
                const fade = t < 0.76 ? 1 : (1 - t) / 0.24;
                pill.alpha = fade;
                txt.alpha = fade;
              },
            });

            // Chuva de partículas temáticas pela mesa
            for (let i = 0; i < 18; i += 1) {
              const pNode = new Container();
              const dot = new Graphics();
              dot.circle(0, 0, 2.5 + (i % 3)).fill({
                color: i % 2 === 0 ? theme.primary : theme.secondary,
                alpha: 0.9,
              });
              pNode.addChild(dot);
              const px = w * 0.08 + Math.random() * w * 0.84;
              const drift = (Math.random() - 0.5) * 44;
              addAnim({
                elapsed: 0,
                duration: 1.2 + Math.random() * 0.5,
                delay: i * 0.04,
                node: pNode,
                update: (pt) => {
                  pNode.position.set(px + drift * pt, -10 + h * 0.88 * pt);
                  pNode.alpha = pt < 0.75 ? 0.9 : (1 - pt) / 0.25;
                },
              });
            }
            break;
          }

          case 'victory': {
            spawnVictoryCoinDrop(22, 0.05);
            spawnSparkBurst({ x: cx, y: cy * 0.65 }, 16, [0xfce598, 0xffa63d, 0xffffff], [40, 140], 0.85, 0.1);
            break;
          }
        }
      };

      spawnFxRef.current = spawnFx;
      void preloadDefaultTavernAssets();

      let tickTime = 0;
      let victoryRainTimer = 0;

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
          layers.hearthOuter.alpha = 0.65;
          layers.hearthCore.alpha = 0.65;
          layers.candleLeft.alpha = 0.6;
          layers.candleRight.alpha = 0.65;
          return;
        }

        tickTime += dt;

        // Tremular orgânico quente da lareira e velas
        const hearthFlicker =
          0.78 + Math.sin(tickTime * 4.3) * 0.14 + Math.sin(tickTime * 9.7) * 0.08;
        layers.hearthOuter.alpha = hearthFlicker;
        layers.hearthCore.alpha =
          0.72 + Math.sin(tickTime * 5.9 + 0.7) * 0.18 + Math.cos(tickTime * 11.3) * 0.08;
        layers.candleLeft.alpha = 0.72 + Math.sin(tickTime * 3.4 + 1.1) * 0.22;
        layers.candleRight.alpha = 0.74 + Math.sin(tickTime * 3.1 + 2.5) * 0.22;

        // Chuva contínua suave de moedas/faíscas enquanto a vitória estiver ativa
        if (useTableFxStore.getState().victoryActive) {
          victoryRainTimer += dt;
          if (victoryRainTimer >= 0.42 && activeAnimsRef.current.length < 48) {
            victoryRainTimer = 0;
            spawnVictoryCoinDrop(4, 0.08);
          }
        } else {
          victoryRainTimer = 0;
        }

        for (const ember of layers.embers) {
          ember.graphic.visible = true;
          ember.life += ticker.deltaTime;
          ember.y -= ember.vy * ticker.deltaTime;
          ember.x +=
            (ember.vx + Math.sin(tickTime * 1.5 + ember.life * 0.03) * 0.1) * ticker.deltaTime;
          if (ember.y < -12 || ember.life > ember.maxLife) {
            ember.y = ember.fromLeftHearth
              ? app.screen.height * (0.45 + Math.random() * 0.45)
              : app.screen.height + 8;
            ember.x = ember.fromLeftHearth
              ? Math.random() * app.screen.width * 0.22
              : Math.random() * app.screen.width;
            ember.life = 0;
          }
          ember.graphic.position.set(ember.x, ember.y);
          ember.graphic.alpha = ember.alpha * (0.42 + 0.58 * Math.sin(ember.life * 0.045));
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
