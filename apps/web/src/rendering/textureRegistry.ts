import { Assets, type Texture } from 'pixi.js';
import type { CharacterId } from '@taverna/shared';

export type TextureSlotKey =
  | `character:${CharacterId}`
  | 'card:back'
  | `avatar:${string}`
  | 'prop:table'
  | 'prop:candle'
  | 'prop:coin'
  | 'prop:mug';

export interface AssetManifestEntry {
  key: TextureSlotKey;
  url: string;
}

const loadedTextures = new Map<TextureSlotKey, Texture>();
const pendingUrls = new Map<TextureSlotKey, string>();

/**
 * Registra uma URL de asset (ex.: sprite 16-bit da Fase 6 em /assets/...).
 * A mesa PixiJS consulta este registro automaticamente e cai no desenho vetorial
 * quando a textura ainda não foi carregada.
 */
export function registerTextureUrl(key: TextureSlotKey, url: string): void {
  pendingUrls.set(key, url);
}

export function registerTextureManifest(entries: AssetManifestEntry[]): void {
  for (const entry of entries) {
    pendingUrls.set(entry.key, entry.url);
  }
}

export async function preloadRegisteredTextures(): Promise<void> {
  const jobs: Promise<void>[] = [];
  for (const [key, url] of pendingUrls.entries()) {
    if (loadedTextures.has(key)) continue;
    jobs.push(
      Assets.load<Texture>(url)
        .then((texture) => {
          loadedTextures.set(key, texture);
        })
        .catch(() => {
          // Fallback silencioso para desenho procedural até o asset existir
        }),
    );
  }
  await Promise.all(jobs);
}

export function getRegisteredTexture(key: TextureSlotKey): Texture | null {
  return loadedTextures.get(key) ?? null;
}

export function clearTextureRegistry(): void {
  loadedTextures.clear();
  pendingUrls.clear();
}
