import { Container, Graphics, Sprite, Text, TextStyle } from 'pixi.js';
import type { CharacterId, PlayerId } from '@taverna/shared';
import { PALETTE } from '@taverna/config';
import { getRegisteredTexture } from './textureRegistry.js';
import {
  CHARACTER_SIGNATURE_META,
  type ShakeIntensity,
} from '../animations/tableAnimations.js';

export interface FxPoint {
  x: number;
  y: number;
}

export interface FxAnimItem {
  elapsed: number;
  duration: number;
  delay: number;
  node: Container;
  update: (t: number) => void;
}

export interface CharacterSignatureContext {
  getAnchorPoint: (who: PlayerId | 'treasury' | 'deck' | 'center') => FxPoint;
  addAnim: (item: FxAnimItem) => void;
  spawnSparkBurst: (
    origin: FxPoint,
    count: number,
    colors: number[],
    speedRange: [number, number],
    duration?: number,
    delay?: number,
  ) => void;
  triggerShake: (intensity?: ShakeIntensity) => void;
  reducedMotion: boolean;
}

function hexToNum(hex: string): number {
  return Number.parseInt(hex.replace('#', ''), 16);
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function quadBezier(p0: FxPoint, p1: FxPoint, p2: FxPoint, t: number): FxPoint {
  const inv = 1 - t;
  return {
    x: inv * inv * p0.x + 2 * inv * t * p1.x + t * t * p2.x,
    y: inv * inv * p0.y + 2 * inv * t * p1.y + t * t * p2.y,
  };
}

function cubicBezier(p0: FxPoint, p1: FxPoint, p2: FxPoint, p3: FxPoint, t: number): FxPoint {
  const inv = 1 - t;
  return {
    x:
      inv * inv * inv * p0.x +
      3 * inv * inv * t * p1.x +
      3 * inv * t * t * p2.x +
      t * t * t * p3.x,
    y:
      inv * inv * inv * p0.y +
      3 * inv * inv * t * p1.y +
      3 * inv * t * t * p2.y +
      t * t * t * p3.y,
  };
}

function createCoinNode(size: number, haloColor?: number): Container {
  const node = new Container();
  if (haloColor !== undefined) {
    const halo = new Graphics();
    halo.circle(0, 0, size * 0.68).fill({ color: haloColor, alpha: 0.28 });
    node.addChild(halo);
  }
  const coinTex = getRegisteredTexture('prop:coin');
  if (coinTex) {
    const spr = new Sprite(coinTex);
    spr.anchor.set(0.5);
    spr.width = size;
    spr.height = size;
    node.addChild(spr);
  } else {
    const g = new Graphics();
    g.circle(0, 0, size * 0.44)
      .fill(hexToNum(PALETTE.gold))
      .stroke({ color: 0x5c3710, width: 1.6 });
    node.addChild(g);
  }
  return node;
}

function createCardBackNode(width: number, height: number, glowColor: number): Container {
  const node = new Container();
  const aura = new Graphics();
  aura
    .roundRect(-width / 2 - 4, -height / 2 - 4, width + 8, height + 8, 6)
    .fill({ color: glowColor, alpha: 0.3 });
  node.addChild(aura);

  const backTex = getRegisteredTexture('card:back');
  if (backTex) {
    const spr = new Sprite(backTex);
    spr.anchor.set(0.5);
    spr.width = width;
    spr.height = height;
    node.addChild(spr);
  } else {
    const g = new Graphics();
    g.roundRect(-width / 2, -height / 2, width, height, 4)
      .fill(hexToNum(PALETTE.woodLight))
      .stroke({ color: glowColor, width: 1.8 });
    node.addChild(g);
  }
  return node;
}

function spawnSignatureBanner(
  ctx: CharacterSignatureContext,
  pt: FxPoint,
  characterId: CharacterId,
  delay = 0.06,
  reduced = false,
): void {
  const meta = CHARACTER_SIGNATURE_META[characterId];
  const primaryNum = hexToNum(meta.primary);
  const secondaryNum = hexToNum(meta.secondary);

  const node = new Container();
  const txt = new Text({
    text: meta.banner,
    style: new TextStyle({
      fontFamily: 'Georgia, serif',
      fontSize: 13.5,
      fontWeight: 'bold',
      letterSpacing: 0.6,
      fill: meta.text,
      stroke: { color: '#140A06', width: 3 },
      dropShadow: { color: '#000000', alpha: 0.85, blur: 4, distance: 1.5 },
    }),
  });
  txt.anchor.set(0.5);

  const padX = 14;
  const padY = 6;
  const pillW = Math.max(146, txt.width + padX * 2);
  const pillH = txt.height + padY * 2;

  const pill = new Graphics();
  pill
    .roundRect(-pillW / 2, -pillH / 2, pillW, pillH, 10)
    .fill({ color: 0x160b07, alpha: 0.92 })
    .stroke({ color: primaryNum, width: 2 })
    .roundRect(-pillW / 2 + 3, -pillH / 2 + 3, pillW - 6, pillH - 6, 7)
    .stroke({ color: secondaryNum, width: 1, alpha: 0.55 });

  node.addChild(pill, txt);
  node.position.set(pt.x, pt.y - 34);

  ctx.addAnim({
    elapsed: 0,
    duration: reduced ? 1.05 : 1.35,
    delay,
    node,
    update: (t) => {
      if (reduced) {
        const fade = t < 0.2 ? t / 0.2 : t > 0.72 ? (1 - t) / 0.28 : 1;
        node.alpha = fade * 0.94;
        return;
      }
      const pop = t < 0.16 ? 0.72 + easeOutBack(t / 0.16) * 0.28 : 1;
      node.scale.set(pop);
      node.position.y = pt.y - 34 - easeOutCubic(t) * 26;
      node.alpha = t < 0.72 ? 1 : (1 - t) / 0.28;
    },
  });
}

export function spawnCharacterSignatureFx(
  ctx: CharacterSignatureContext,
  characterId: CharacterId,
  actorId: PlayerId,
  targetId?: PlayerId,
): void {
  const actorPt = ctx.getAnchorPoint(actorId);
  const targetPt = targetId ? ctx.getAnchorPoint(targetId) : null;
  const centerPt = ctx.getAnchorPoint('center');
  const deckPt = ctx.getAnchorPoint('deck');
  const meta = CHARACTER_SIGNATURE_META[characterId];
  const primaryNum = hexToNum(meta.primary);

  // Modo movimento reduzido: aura suave sem shake nem partículas excessivas
  if (ctx.reducedMotion) {
    const focusPt =
      characterId === 'mercador' || characterId === 'alquimista'
        ? actorPt
        : (targetPt ?? actorPt);

    const halo = new Container();
    halo.position.set(focusPt.x, focusPt.y);
    const ring = new Graphics();
    ring
      .circle(0, 0, 36)
      .fill({ color: primaryNum, alpha: 0.14 })
      .stroke({ color: primaryNum, width: 2.2, alpha: 0.75 });
    halo.addChild(ring);

    ctx.addAnim({
      elapsed: 0,
      duration: 1.05,
      delay: 0,
      node: halo,
      update: (t) => {
        const fade = t < 0.22 ? t / 0.22 : t > 0.7 ? (1 - t) / 0.3 : 1;
        halo.alpha = fade;
      },
    });

    spawnSignatureBanner(ctx, focusPt, characterId, 0, true);
    return;
  }

  switch (characterId) {
    // 1. Aldren — O Mercador: Chuva de Ouro Real
    case 'mercador': {
      const auraNode = new Container();
      auraNode.position.set(centerPt.x, centerPt.y);

      const outerGlow = new Graphics();
      outerGlow
        .circle(0, 0, 56)
        .fill({ color: 0xffa826, alpha: 0.16 })
        .stroke({ color: 0xf4c95d, width: 3, alpha: 0.85 });
      const innerGlow = new Graphics();
      innerGlow
        .circle(0, 0, 32)
        .fill({ color: 0xfce598, alpha: 0.28 })
        .stroke({ color: 0xfff0b8, width: 1.8, alpha: 0.9 });
      auraNode.addChild(outerGlow, innerGlow);

      ctx.addAnim({
        elapsed: 0,
        duration: 1.05,
        delay: 0,
        node: auraNode,
        update: (t) => {
          const e = easeOutCubic(t);
          outerGlow.scale.set(0.55 + e * 1.35);
          outerGlow.alpha = t < 0.4 ? t / 0.4 : (1 - t) / 0.6;
          innerGlow.scale.set(0.65 + Math.sin(t * Math.PI) * 0.55);
          innerGlow.alpha = 1 - t;
        },
      });

      // Cascata cintilante de 9 moedas em arco amplo do centro até o Mercador
      const coinCount = 9;
      for (let i = 0; i < coinCount; i += 1) {
        const spread = (i - (coinCount - 1) / 2) * 34;
        const crestY = Math.min(centerPt.y, actorPt.y) - 96 - Math.abs(spread) * 0.28;
        const ctrlPt: FxPoint = {
          x: (centerPt.x + actorPt.x) / 2 + spread,
          y: crestY,
        };
        const coinNode = createCoinNode(22 + (i % 3) * 2, 0xfce19d);
        coinNode.position.set(centerPt.x, centerPt.y);
        const delay = i * 0.05;

        ctx.addAnim({
          elapsed: 0,
          duration: 0.68,
          delay,
          node: coinNode,
          update: (t) => {
            const e = easeOutCubic(t);
            const pos = quadBezier(centerPt, ctrlPt, actorPt, e);
            coinNode.position.set(pos.x, pos.y);
            coinNode.rotation = t * (5.5 + (i % 3));
            coinNode.scale.set(0.75 + Math.sin(t * Math.PI) * 0.42);
            coinNode.alpha = t < 0.85 ? 1 : (1 - t) / 0.15;
          },
        });

        [0.35, 0.7].forEach((sampleT) => {
          const sp = quadBezier(centerPt, ctrlPt, actorPt, sampleT);
          const glint = new Container();
          const g = new Graphics();
          g.rect(-2.5, -2.5, 5, 5).fill({ color: 0xfff0b8, alpha: 0.95 });
          glint.addChild(g);
          glint.position.set(sp.x, sp.y);
          ctx.addAnim({
            elapsed: 0,
            duration: 0.3,
            delay: delay + sampleT * 0.5,
            node: glint,
            update: (gt) => {
              glint.position.y = sp.y - gt * 14;
              glint.rotation = gt * 4;
              glint.alpha = 1 - gt;
            },
          });
        });
      }

      ctx.spawnSparkBurst(centerPt, 10, [0xfce598, 0xffa826, 0xffffff], [24, 68], 0.52, 0.04);
      ctx.spawnSparkBurst(actorPt, 14, [0xfce598, 0xf4c95d, 0xff9e2c], [22, 64], 0.56, 0.55);
      spawnSignatureBanner(ctx, { x: centerPt.x, y: centerPt.y - 10 }, characterId, 0.05);
      break;
    }

    // 2. Nyra — A Ladina: Sombra Furtiva
    case 'ladina': {
      const fromPt = targetPt ?? centerPt;
      const dx = actorPt.x - fromPt.x;
      const dy = actorPt.y - fromPt.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const perpX = -dy / len;
      const perpY = dx / len;
      const sway = Math.min(92, Math.max(46, len * 0.28));

      const c1: FxPoint = {
        x: fromPt.x + dx * 0.32 + perpX * sway,
        y: fromPt.y + dy * 0.32 + perpY * sway,
      };
      const c2: FxPoint = {
        x: fromPt.x + dx * 0.68 - perpX * sway,
        y: fromPt.y + dy * 0.68 - perpY * sway,
      };

      // Rastro carmesim/roxo em curva S
      const ribbon = new Container();
      const ribbonG = new Graphics();
      ribbon.addChild(ribbonG);
      ctx.addAnim({
        elapsed: 0,
        duration: 0.72,
        delay: 0.06,
        node: ribbon,
        update: (t) => {
          ribbonG.clear();
          const steps = 22;
          const head = Math.min(1, t * 1.45);
          const tail = Math.max(0, t * 1.45 - 0.55);
          if (head <= tail) return;

          const startPt = cubicBezier(fromPt, c1, c2, actorPt, tail);
          ribbonG.moveTo(startPt.x, startPt.y);
          for (let s = 1; s <= steps; s += 1) {
            const u = tail + ((head - tail) * s) / steps;
            const pt = cubicBezier(fromPt, c1, c2, actorPt, u);
            ribbonG.lineTo(pt.x, pt.y);
          }
          ribbonG.stroke({ color: 0x7b2cbf, width: 10, alpha: (1 - t) * 0.55 });

          ribbonG.moveTo(startPt.x, startPt.y);
          for (let s = 1; s <= steps; s += 1) {
            const u = tail + ((head - tail) * s) / steps;
            const pt = cubicBezier(fromPt, c1, c2, actorPt, u);
            ribbonG.lineTo(pt.x, pt.y);
          }
          ribbonG.stroke({ color: 0xd9385a, width: 4, alpha: (1 - t) * 0.92 });
        },
      });

      // Brilho rápido de adaga prateada no alvo
      const daggerNode = new Container();
      daggerNode.position.set(fromPt.x, fromPt.y);
      const blade = new Graphics();
      blade
        .poly([0, -28, 7, -6, 0, 22, -7, -6])
        .fill({ color: 0xeaf2ff, alpha: 0.96 })
        .stroke({ color: 0xc93b5b, width: 2 });
      const hilt = new Graphics();
      hilt.rect(-10, -8, 20, 3.5).fill({ color: 0xf4d382, alpha: 0.95 });
      const glintCross = new Graphics();
      glintCross
        .moveTo(-22, 0)
        .lineTo(22, 0)
        .stroke({ color: 0xffffff, width: 2.2, alpha: 0.9 })
        .moveTo(0, -22)
        .lineTo(0, 22)
        .stroke({ color: 0xffffff, width: 2.2, alpha: 0.9 });
      daggerNode.addChild(blade, hilt, glintCross);

      ctx.addAnim({
        elapsed: 0,
        duration: 0.42,
        delay: 0,
        node: daggerNode,
        update: (t) => {
          daggerNode.rotation = -0.8 + easeOutCubic(t) * 1.9;
          daggerNode.scale.set(0.6 + Math.sin(t * Math.PI) * 0.65);
          daggerNode.alpha = t < 0.65 ? 1 : (1 - t) / 0.35;
        },
      });

      // Moedas puxadas em velocidade pela curva S
      for (let i = 0; i < 5; i += 1) {
        const coin = createCoinNode(20, 0xc93b5b);
        coin.position.set(fromPt.x, fromPt.y);
        ctx.addAnim({
          elapsed: 0,
          duration: 0.46,
          delay: 0.12 + i * 0.055,
          node: coin,
          update: (t) => {
            const e = easeInOutQuad(t);
            const pt = cubicBezier(fromPt, c1, c2, actorPt, e);
            coin.position.set(pt.x, pt.y);
            coin.rotation = t * 9;
            coin.scale.set(0.75 + Math.sin(t * Math.PI) * 0.35);
            coin.alpha = t < 0.85 ? 1 : (1 - t) / 0.15;
          },
        });
      }

      ctx.spawnSparkBurst(fromPt, 10, [0xeaf2ff, 0xc93b5b, 0x9b4dca], [18, 54], 0.44, 0.04);
      ctx.spawnSparkBurst(actorPt, 10, [0xf4d382, 0xc93b5b, 0x9b4dca], [18, 52], 0.46, 0.5);
      spawnSignatureBanner(ctx, fromPt, characterId, 0.06);
      break;
    }

    // 3. Thoran — O Guardião: Égide Real
    case 'guardiao': {
      const focusPt = targetPt ?? actorPt;
      const aegisNode = new Container();
      aegisNode.position.set(focusPt.x, focusPt.y);

      const auraSphere = new Graphics();
      auraSphere
        .circle(0, 0, 52)
        .fill({ color: 0x3b82c4, alpha: 0.2 })
        .circle(0, 0, 38)
        .fill({ color: 0xf4d382, alpha: 0.14 });
      aegisNode.addChild(auraSphere);

      // 3 anéis rúnicos concêntricos giratórios
      const buildRunicRing = (radius: number, color: number, notches: number, width: number) => {
        const ring = new Graphics();
        ring.circle(0, 0, radius).stroke({ color, width, alpha: 0.92 });
        for (let i = 0; i < notches; i += 1) {
          const a = (Math.PI * 2 * i) / notches;
          const x1 = Math.cos(a) * (radius - 5);
          const y1 = Math.sin(a) * (radius - 5);
          const x2 = Math.cos(a) * (radius + 5);
          const y2 = Math.sin(a) * (radius + 5);
          ring.moveTo(x1, y1).lineTo(x2, y2).stroke({ color, width: 2, alpha: 0.95 });
        }
        return ring;
      };

      const ringOuter = buildRunicRing(52, 0x5aa8e6, 12, 2.6);
      const ringMid = buildRunicRing(40, 0xf4d382, 8, 2.2);
      const ringInner = buildRunicRing(28, 0xbfe2ff, 6, 1.8);
      aegisNode.addChild(ringOuter, ringMid, ringInner);

      const shieldHolder = new Container();
      const shieldTex = getRegisteredTexture('prop:shield');
      if (shieldTex) {
        const spr = new Sprite(shieldTex);
        spr.anchor.set(0.5);
        spr.width = 50;
        spr.height = 50;
        shieldHolder.addChild(spr);
      } else {
        const sh = new Graphics();
        sh.poly([0, -24, 20, -14, 16, 10, 0, 25, -16, 10, -20, -14])
          .fill({ color: 0x1e3e5c, alpha: 0.94 })
          .stroke({ color: 0xf4d382, width: 3 });
        shieldHolder.addChild(sh);
      }
      aegisNode.addChild(shieldHolder);

      ctx.addAnim({
        elapsed: 0,
        duration: 1.25,
        delay: 0,
        node: aegisNode,
        update: (t) => {
          const pop = t < 0.22 ? 0.45 + easeOutBack(t / 0.22) * 0.58 : 1.03;
          shieldHolder.scale.set(pop);
          ringOuter.rotation = t * 2.4;
          ringMid.rotation = -t * 3.4;
          ringInner.rotation = t * 4.2;
          auraSphere.scale.set(0.85 + Math.sin(t * Math.PI) * 0.35);
          aegisNode.alpha = t < 0.74 ? 1 : (1 - t) / 0.26;
        },
      });

      ctx.spawnSparkBurst(focusPt, 14, [0x5aa8e6, 0xf4d382, 0xd4eeff], [28, 72], 0.62, 0.12);
      spawnSignatureBanner(ctx, focusPt, characterId, 0.08);
      break;
    }

    // 4. Vesper — A Assassina: Golpe das Sombras
    case 'assassina': {
      const focusPt = targetPt ?? centerPt;

      // Névoa escura breve sobre o alvo
      for (let i = 0; i < 6; i += 1) {
        const angle = (Math.PI * 2 * i) / 6;
        const puff = new Container();
        const g = new Graphics();
        g.circle(0, 0, 22 + (i % 3) * 7).fill({
          color: i % 2 === 0 ? 0x1a090d : 0x3a0f18,
          alpha: 0.78,
        });
        puff.addChild(g);
        const startX = focusPt.x + Math.cos(angle) * 18;
        const startY = focusPt.y + Math.sin(angle) * 14;
        puff.position.set(startX, startY);

        ctx.addAnim({
          elapsed: 0,
          duration: 0.58,
          delay: 0,
          node: puff,
          update: (t) => {
            const e = easeOutCubic(t);
            puff.position.set(
              startX + Math.cos(angle) * e * 28,
              startY + Math.sin(angle) * e * 22,
            );
            puff.scale.set(0.65 + e * 0.85);
            puff.alpha = t < 0.35 ? t / 0.35 : (1 - t) / 0.65;
          },
        });
      }

      // Duplo corte luminoso em "X" (carmesim + aço brilhante)
      const makeSlash = (rot: number, delay: number) => {
        const sNode = new Container();
        sNode.position.set(focusPt.x, focusPt.y);
        sNode.rotation = rot;

        const g = new Graphics();
        g.poly([-62, 0, 0, -9, 62, 0, 0, 9]).fill({ color: 0xd92b3a, alpha: 0.92 });
        g.poly([-54, 0, 0, -3.6, 54, 0, 0, 3.6]).fill({ color: 0xeef6ff, alpha: 0.98 });
        sNode.addChild(g);

        ctx.addAnim({
          elapsed: 0,
          duration: 0.46,
          delay,
          node: sNode,
          update: (t) => {
            const stretch = t < 0.25 ? 0.2 + easeOutCubic(t / 0.25) * 1.05 : 1.25;
            sNode.scale.set(stretch, Math.max(0.12, 1.15 - t * 0.85));
            sNode.alpha = t < 0.45 ? 1 : (1 - t) / 0.55;
          },
        });
      };

      makeSlash(Math.PI / 4, 0.14);
      makeSlash(-Math.PI / 4, 0.22);

      // Flash central de impacto + estilhaços + screen shake curto
      const flash = new Container();
      flash.position.set(focusPt.x, focusPt.y);
      const flashG = new Graphics();
      flashG.circle(0, 0, 34).fill({ color: 0xffe4e8, alpha: 0.82 });
      flash.addChild(flashG);
      ctx.addAnim({
        elapsed: 0,
        duration: 0.3,
        delay: 0.16,
        node: flash,
        update: (t) => {
          flash.scale.set(0.4 + easeOutCubic(t) * 1.6);
          flash.alpha = 1 - t;
        },
      });

      ctx.spawnSparkBurst(focusPt, 16, [0xd92b3a, 0xeef6ff, 0x8c1622], [32, 92], 0.56, 0.2);
      ctx.triggerShake('light');
      spawnSignatureBanner(ctx, focusPt, characterId, 0.1);
      break;
    }

    // 5. Eldric — O Alquimista: Transmutação Esmeralda
    case 'alquimista': {
      // Fumaça alquímica verde-esmeralda envolvendo o assento do Alquimista
      for (let i = 0; i < 6; i += 1) {
        const angle = (Math.PI * 2 * i) / 6;
        const fume = new Container();
        const g = new Graphics();
        g.circle(0, 0, 20 + (i % 3) * 6).fill({
          color: i % 2 === 0 ? 0x249c68 : 0x3cd08b,
          alpha: 0.28,
        });
        fume.addChild(g);
        const ox = actorPt.x + Math.cos(angle) * 24;
        const oy = actorPt.y + Math.sin(angle) * 16;
        fume.position.set(ox, oy);

        ctx.addAnim({
          elapsed: 0,
          duration: 0.95,
          delay: i * 0.04,
          node: fume,
          update: (t) => {
            fume.position.set(ox + Math.sin(t * 5 + i) * 12, oy - t * 38);
            fume.scale.set(0.75 + t * 0.9);
            fume.alpha = t < 0.3 ? t / 0.3 : (1 - t) / 0.7;
          },
        });
      }

      // Espiral de 12 bolhas luminosas verde-esmeralda e dourado
      for (let i = 0; i < 12; i += 1) {
        const bubble = new Container();
        const r = 3.5 + (i % 4) * 1.6;
        const color = i % 3 === 0 ? 0xf4d382 : 0x5ff0ac;
        const g = new Graphics();
        g.circle(0, 0, r)
          .fill({ color, alpha: 0.55 })
          .stroke({ color: 0xeafff5, width: 1.2, alpha: 0.9 });
        bubble.addChild(g);

        const startAngle = (Math.PI * 2 * i) / 12;
        ctx.addAnim({
          elapsed: 0,
          duration: 0.9,
          delay: i * 0.04,
          node: bubble,
          update: (t) => {
            const ang = startAngle + t * Math.PI * 2.4;
            const radius = 16 + Math.sin(t * Math.PI) * 38;
            bubble.position.set(
              actorPt.x + Math.cos(ang) * radius,
              actorPt.y + Math.sin(ang) * (radius * 0.52) - t * 44,
            );
            bubble.scale.set(0.7 + Math.sin(t * Math.PI) * 0.55);
            bubble.alpha = t < 0.78 ? 1 : (1 - t) / 0.22;
          },
        });
      }

      // 2 cartas orbitando e mergulhando na mão/baralho
      for (let c = 0; c < 2; c += 1) {
        const card = createCardBackNode(30, 42, 0x3cd08b);
        const phase = c * Math.PI;
        const destPt = c === 0 ? actorPt : deckPt;
        ctx.addAnim({
          elapsed: 0,
          duration: 0.98,
          delay: 0.08 + c * 0.1,
          node: card,
          update: (t) => {
            if (t < 0.62) {
              const ot = t / 0.62;
              const ang = phase + ot * Math.PI * 2.2;
              card.position.set(
                actorPt.x + Math.cos(ang) * 58,
                actorPt.y + Math.sin(ang) * 30 - 10,
              );
              card.rotation = Math.sin(ang) * 0.35;
              card.scale.set(0.85 + Math.sin(ot * Math.PI) * 0.25);
              card.alpha = 1;
            } else {
              const dt = easeOutCubic((t - 0.62) / 0.38);
              const startAng = phase + Math.PI * 2.2;
              const sx = actorPt.x + Math.cos(startAng) * 58;
              const sy = actorPt.y + Math.sin(startAng) * 30 - 10;
              card.position.set(sx + (destPt.x - sx) * dt, sy + (destPt.y - sy) * dt);
              card.rotation = dt * 0.8 * (c === 0 ? 1 : -1);
              card.scale.set(1 - dt * 0.35);
              card.alpha = 1 - dt;
            }
          },
        });
      }

      ctx.spawnSparkBurst(actorPt, 12, [0x3cd08b, 0x7cf5b8, 0xf4d382], [22, 62], 0.56, 0.2);
      spawnSignatureBanner(ctx, actorPt, characterId, 0.06);
      break;
    }

    // 6. Morrigan — A Oráculo: Visão Arcana
    case 'oraculo': {
      const focusPt = targetPt ?? centerPt;

      // Orbe/olho místico roxo-azulado pulsante com raios estelares sobre o alvo
      const eyeNode = new Container();
      eyeNode.position.set(focusPt.x, focusPt.y - 6);

      const orbGlow = new Graphics();
      orbGlow
        .circle(0, 0, 46)
        .fill({ color: 0x7a4dff, alpha: 0.2 })
        .circle(0, 0, 30)
        .fill({ color: 0x5ac8fa, alpha: 0.18 });

      const rays = new Graphics();
      for (let i = 0; i < 8; i += 1) {
        const a = (Math.PI * 2 * i) / 8;
        rays
          .moveTo(Math.cos(a) * 20, Math.sin(a) * 20)
          .lineTo(Math.cos(a) * 48, Math.sin(a) * 48)
          .stroke({ color: i % 2 === 0 ? 0x9b6dff : 0x5ac8fa, width: 2, alpha: 0.85 });
      }

      const sclera = new Graphics();
      sclera
        .moveTo(-28, 0)
        .quadraticCurveTo(0, -22, 28, 0)
        .quadraticCurveTo(0, 22, -28, 0)
        .fill({ color: 0x16112c, alpha: 0.92 })
        .stroke({ color: 0xb794ff, width: 2.5 });

      const iris = new Graphics();
      iris
        .circle(0, 0, 10)
        .fill({ color: 0x5ac8fa, alpha: 0.92 })
        .stroke({ color: 0xe5d8ff, width: 1.5 });

      const pupil = new Graphics();
      pupil.poly([0, -7, 3, 0, 0, 7, -3, 0]).fill({ color: 0xffffff, alpha: 0.98 });

      eyeNode.addChild(orbGlow, rays, sclera, iris, pupil);

      ctx.addAnim({
        elapsed: 0,
        duration: 1.25,
        delay: 0,
        node: eyeNode,
        update: (t) => {
          const pulse = 1 + Math.sin(t * Math.PI * 4) * 0.08;
          const open = t < 0.2 ? 0.35 + easeOutBack(t / 0.2) * 0.65 : 1;
          eyeNode.scale.set(open * pulse);
          rays.rotation = t * 1.4;
          eyeNode.alpha = t < 0.74 ? 1 : (1 - t) / 0.26;
        },
      });

      // Constelação de partículas brilhantes conectando o alvo até a Oráculo
      const starNodes: FxPoint[] = [];
      const count = 8;
      for (let i = 0; i < count; i += 1) {
        const u = (i + 1) / (count + 1);
        const jitterX = Math.sin(i * 2.3) * 28;
        const jitterY = Math.cos(i * 1.9) * 20;
        const pt: FxPoint = {
          x: focusPt.x + (actorPt.x - focusPt.x) * u + jitterX,
          y: focusPt.y + (actorPt.y - focusPt.y) * u + jitterY,
        };
        starNodes.push(pt);

        const star = new Container();
        const sg = new Graphics();
        sg.poly([0, -6, 2, -2, 6, 0, 2, 2, 0, 6, -2, 2, -6, 0, -2, -2]).fill({
          color: i % 2 === 0 ? 0xe5d8ff : 0x7dd3fc,
          alpha: 0.95,
        });
        star.addChild(sg);
        star.position.set(pt.x, pt.y);

        ctx.addAnim({
          elapsed: 0,
          duration: 0.75,
          delay: 0.1 + i * 0.065,
          node: star,
          update: (st) => {
            star.scale.set(0.4 + Math.sin(st * Math.PI) * 0.9);
            star.rotation = st * 2.6;
            star.alpha = st < 0.7 ? 1 : (1 - st) / 0.3;
          },
        });
      }

      // Filamentos ligando os nós da constelação
      const linkNode = new Container();
      const linkG = new Graphics();
      linkG.moveTo(focusPt.x, focusPt.y);
      for (const sp of starNodes) {
        linkG.lineTo(sp.x, sp.y);
      }
      linkG.lineTo(actorPt.x, actorPt.y);
      linkG.stroke({ color: 0x9b6dff, width: 2, alpha: 0.65 });
      linkNode.addChild(linkG);
      ctx.addAnim({
        elapsed: 0,
        duration: 0.95,
        delay: 0.14,
        node: linkNode,
        update: (t) => {
          linkNode.alpha = t < 0.3 ? t / 0.3 : (1 - t) / 0.7;
        },
      });

      ctx.spawnSparkBurst(focusPt, 12, [0x9b6dff, 0x5ac8fa, 0xffffff], [20, 60], 0.56, 0.12);
      spawnSignatureBanner(ctx, focusPt, characterId, 0.08);
      break;
    }

    // 7. Brakk — O Bárbaro: Machado Esmagador
    case 'barbaro': {
      const focusPt = targetPt ?? centerPt;

      // Arco pesado incandescente (laranja-fogo + aço) descendo sobre o alvo
      const cleaveNode = new Container();
      cleaveNode.position.set(focusPt.x, focusPt.y);

      const fireArc = new Graphics();
      fireArc
        .arc(0, 0, 58, -Math.PI * 0.88, Math.PI * 0.12)
        .stroke({ color: 0xff5a1f, width: 15, alpha: 0.9 });
      const moltenArc = new Graphics();
      moltenArc
        .arc(0, 0, 58, -Math.PI * 0.84, Math.PI * 0.14)
        .stroke({ color: 0xffc857, width: 7, alpha: 0.96 });
      const steelEdge = new Graphics();
      steelEdge
        .arc(0, 0, 62, -Math.PI * 0.78, Math.PI * 0.15)
        .stroke({ color: 0xe2e8f0, width: 3.5, alpha: 0.98 });

      cleaveNode.addChild(fireArc, moltenArc, steelEdge);

      ctx.addAnim({
        elapsed: 0,
        duration: 0.44,
        delay: 0,
        node: cleaveNode,
        update: (t) => {
          const e = easeOutCubic(t);
          cleaveNode.rotation = -1.35 + e * 1.95;
          cleaveNode.scale.set(0.75 + e * 0.45);
          cleaveNode.alpha = t < 0.62 ? 1 : (1 - t) / 0.38;
        },
      });

      // Onda de choque flamejante + moedas estilhaçadas voando para todos os lados
      const shock = new Container();
      shock.position.set(focusPt.x, focusPt.y);
      const shockRing = new Graphics();
      shockRing
        .circle(0, 0, 32)
        .fill({ color: 0xff6b2b, alpha: 0.25 })
        .stroke({ color: 0xff9f40, width: 5, alpha: 0.95 });
      shock.addChild(shockRing);

      ctx.addAnim({
        elapsed: 0,
        duration: 0.52,
        delay: 0.18,
        node: shock,
        update: (t) => {
          const e = easeOutCubic(t);
          shock.scale.set(0.5 + e * 2.1);
          shock.alpha = 1 - t;
        },
      });

      // 6 moedas estilhaçadas voando para todos os lados
      for (let i = 0; i < 6; i += 1) {
        const ang = (Math.PI * 2 * i) / 6 + (Math.random() - 0.5) * 0.35;
        const dist = 54 + Math.random() * 44;
        const coinShard = createCoinNode(16, 0xff6b2b);
        coinShard.position.set(focusPt.x, focusPt.y);

        ctx.addAnim({
          elapsed: 0,
          duration: 0.62,
          delay: 0.18,
          node: coinShard,
          update: (t) => {
            const e = easeOutCubic(t);
            coinShard.position.set(
              focusPt.x + Math.cos(ang) * dist * e,
              focusPt.y + Math.sin(ang) * dist * e + t * t * 34,
            );
            coinShard.rotation = t * 11 * (i % 2 === 0 ? 1 : -1);
            coinShard.scale.set(1 - t * 0.5);
            coinShard.alpha = t < 0.72 ? 1 : (1 - t) / 0.28;
          },
        });
      }

      ctx.spawnSparkBurst(
        focusPt,
        18,
        [0xff6b2b, 0xffc857, 0xe2e8f0, 0xd92b3a],
        [34, 106],
        0.62,
        0.18,
      );
      ctx.triggerShake('heavy');
      spawnSignatureBanner(ctx, focusPt, characterId, 0.08);
      break;
    }

    // 8. Silas — O Ilusionista: Truque de Espelhos
    case 'ilusionista': {
      const otherPt = targetPt ?? deckPt;
      const midPt: FxPoint = {
        x: (actorPt.x + otherPt.x) / 2,
        y: (actorPt.y + otherPt.y) / 2,
      };

      // Nuvem de fumaça roxa/dourada nos dois pontos
      [actorPt, otherPt].forEach((origin) => {
        for (let i = 0; i < 5; i += 1) {
          const ang = (Math.PI * 2 * i) / 5;
          const puff = new Container();
          const g = new Graphics();
          g.circle(0, 0, 18 + (i % 3) * 6).fill({
            color: i % 2 === 0 ? 0x8b46d9 : 0xf4d382,
            alpha: 0.28,
          });
          puff.addChild(g);
          puff.position.set(origin.x, origin.y);
          ctx.addAnim({
            elapsed: 0,
            duration: 0.85,
            delay: i * 0.03,
            node: puff,
            update: (t) => {
              const e = easeOutCubic(t);
              puff.position.set(
                origin.x + Math.cos(ang + t * 2) * e * 34,
                origin.y + Math.sin(ang + t * 2) * e * 26,
              );
              puff.scale.set(0.6 + e * 0.9);
              puff.alpha = t < 0.35 ? t / 0.35 : (1 - t) / 0.65;
            },
          });
        }
      });

      // Vórtice duplo de 4 cartas brilhantes trocando entre o Ilusionista e o alvo
      const vortexSpecs: Array<{ start: FxPoint; end: FxPoint; dir: number; delay: number }> = [
        { start: actorPt, end: otherPt, dir: 1, delay: 0.04 },
        { start: otherPt, end: actorPt, dir: -1, delay: 0.04 },
        { start: actorPt, end: otherPt, dir: -1, delay: 0.16 },
        { start: otherPt, end: actorPt, dir: 1, delay: 0.16 },
      ];

      vortexSpecs.forEach(({ start, end, dir, delay }) => {
        const card = createCardBackNode(28, 40, dir > 0 ? 0xb86bff : 0xf4d382);
        const ctrl: FxPoint = {
          x: midPt.x + dir * 74,
          y: midPt.y - 46 * dir,
        };
        ctx.addAnim({
          elapsed: 0,
          duration: 0.82,
          delay,
          node: card,
          update: (t) => {
            const e = easeInOutQuad(t);
            const base = quadBezier(start, ctrl, end, e);
            const swirl = Math.sin(t * Math.PI * 3) * 16 * (1 - Math.abs(t - 0.5) * 1.6);
            card.position.set(base.x + swirl * dir, base.y - Math.cos(t * Math.PI * 3) * 10);
            card.rotation = t * Math.PI * 2.2 * dir;
            card.scale.set(0.8 + Math.sin(t * Math.PI) * 0.35);
            card.alpha = t < 0.86 ? 1 : (1 - t) / 0.14;
          },
        });
      });

      ctx.spawnSparkBurst(actorPt, 10, [0xb86bff, 0xf4d382, 0xffffff], [18, 56], 0.5, 0.12);
      ctx.spawnSparkBurst(otherPt, 10, [0xb86bff, 0xf4d382, 0xffffff], [18, 56], 0.5, 0.12);
      spawnSignatureBanner(ctx, midPt, characterId, 0.08);
      break;
    }
  }
}
