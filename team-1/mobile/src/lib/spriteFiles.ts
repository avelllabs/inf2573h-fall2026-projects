import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';

import { SPRITE_PNGS } from '@/assets/spritePngs';

// iPhone widgets and notification pictures need image files, not the app's SVG strings. These copy the
// exported PNGs (assets/sprites, made by scripts/export-sprites.mjs) to a folder on the phone.

type Source = (key: string) => number | undefined;
const pixelSource: Source = (key) => SPRITE_PNGS[key];

// Copies each picture into `dir` once and returns key -> file URL. Missing pictures are left out.
// `source` finds the bundled PNG for a key: the pixel sprites by default, or a theme's art (lib/themeArtFiles).
export async function ensureSpriteFiles(keys: string[], dir: Directory, source: Source = pixelSource): Promise<Record<string, string>> {
  const urls: Record<string, string> = {};
  dir.create({ intermediates: true, idempotent: true });
  for (const key of new Set(keys)) {
    const module = source(key);
    if (!module) continue;
    const target = new File(dir, `${key}.png`);
    if (!target.exists) {
      const asset = Asset.fromModule(module);
      await asset.downloadAsync();
      if (!asset.localUri) continue;
      new File(asset.localUri).copy(target);
    }
    urls[key] = target.uri;
  }
  return urls;
}

// A fresh one-off copy for a notification. The system takes ownership of an attached file, so a shared
// copy could vanish after the first notification that used it.
export async function spriteFileForAttachment(key: string, source: Source = pixelSource): Promise<string | null> {
  const module = source(key);
  if (!module) return null;
  const asset = Asset.fromModule(module);
  await asset.downloadAsync();
  if (!asset.localUri) return null;
  const dir = new Directory(Paths.cache, 'nudge-pictures');
  dir.create({ intermediates: true, idempotent: true });
  const target = new File(dir, `${key}-${Date.now()}.png`);
  new File(asset.localUri).copy(target);
  return target.uri;
}
