import { Assets, type Texture } from 'pixi.js';
import type { CharacterId } from '@taverna/shared';
import { AVATARS, BOT_ROSTER, CHARACTERS } from '@taverna/game-content';

export type TextureSlotKey =
  | `character:${CharacterId}`
  | 'card:back'
  | `avatar:${string}`
  | 'prop:wood-tile'
  | 'prop:candle'
  | 'prop:coin'
  | 'prop:luck-token'
  | 'prop:mug'
  | 'prop:shield'
  | 'logo:taverna';

export interface AssetManifestEntry {
  key: TextureSlotKey;
  url: string;
}

const loadedTextures = new Map<TextureSlotKey, Texture>();
const pendingUrls = new Map<TextureSlotKey, string>();
let defaultManifestRegistered = false;
let preloadPromise: Promise<void> | null = null;

export function buildDefaultTavernAssetManifest(): AssetManifestEntry[] {
  const entries: AssetManifestEntry[] = [
    { key: 'card:back', url: '/assets/cards/card-back.png' },
    { key: 'prop:wood-tile', url: '/assets/props/wood-tile.png' },
    { key: 'prop:candle', url: '/assets/props/candle.png' },
    { key: 'prop:coin', url: '/assets/props/coin.png' },
    { key: 'prop:luck-token', url: '/assets/props/luck-token.png' },
    { key: 'prop:mug', url: '/assets/props/mug.png' },
    { key: 'prop:shield', url: '/assets/props/shield.png' },
    { key: 'logo:taverna', url: '/assets/logo-taverna.png' },
  ];

  for (const charId of Object.keys(CHARACTERS) as CharacterId[]) {
    entries.push({ key: `character:${charId}`, url: `/assets/cards/${charId}.png` });
  }

  for (const avatarId of AVATARS) {
    entries.push({ key: `avatar:${avatarId}`, url: `/assets/avatars/${avatarId}.png` });
  }

  for (const bot of BOT_ROSTER) {
    entries.push({ key: `avatar:${bot.avatar}`, url: `/assets/avatars/${bot.avatar}.png` });
  }

  return entries;
}

export function registerTextureUrl(key: TextureSlotKey, url: string): void {
  pendingUrls.set(key, url);
}

export function registerTextureManifest(entries: AssetManifestEntry[]): void {
  for (const entry of entries) {
    pendingUrls.set(entry.key, entry.url);
  }
}

export function registerDefaultTavernAssets(): void {
  if (defaultManifestRegistered) return;
  defaultManifestRegistered = true;
  registerTextureManifest(buildDefaultTavernAssetManifest());
}

export async function preloadRegisteredTextures(): Promise<void> {
  const jobs: Promise<void>[] = [];
  for (const [key, url] of pendingUrls.entries()) {
    if (loadedTextures.has(key)) continue;
    jobs.push(
      Assets.load<Texture>(url)
        .then((texture) => {
          // Garante renderização 16-bit nítida (sem blur bilinear)
          if (texture.source) {
            texture.source.scaleMode = 'nearest';
          }
          loadedTextures.set(key, texture);
        })
        .catch(() => {
          // Fallback silencioso para desenho vetorial caso um arquivo falhe
        }),
    );
  }
  await Promise.all(jobs);
}

export function preloadDefaultTavernAssets(): Promise<void> {
  registerDefaultTavernAssets();
  if (!preloadPromise) {
    preloadPromise = preloadRegisteredTextures().finally(() => {
      preloadPromise = null;
    });
  }
  return preloadPromise;
}

export function getRegisteredTexture(key: TextureSlotKey): Texture | null {
  return loadedTextures.get(key) ?? null;
}

export function clearTextureRegistry(): void {
  loadedTextures.clear();
  pendingUrls.clear();
  defaultManifestRegistered = false;
  preloadPromise = null;
}
