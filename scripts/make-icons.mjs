import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const brandDir = path.join(projectRoot, 'public', 'brand');
const sourcePath = path.join(brandDir, 'quantaq-logo.jpeg');

const source = sharp(sourcePath).ensureAlpha().raw();
const { data, info } = await source.toBuffer({ resolveWithObject: true });

for (let offset = 0; offset < data.length; offset += 4) {
  const r = data[offset];
  const g = data[offset + 1];
  const b = data[offset + 2];
  const brightness = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const fade = Math.max(0, Math.min(1, (brightness - 40) / 40));
  const smoothFade = fade * fade * (3 - 2 * fade);
  data[offset + 3] = brightness < 40 ? 0 : brightness < 80 ? Math.round(smoothFade * 255) : 255;
}

const trimmed = await sharp(data, { raw: info })
  .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 })
  .resize(430, 430, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .extend({
    top: 41,
    bottom: 41,
    left: 41,
    right: 41,
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  })
  .png()
  .toBuffer();

const markPath = path.join(brandDir, 'logo-mark.png');
await sharp(trimmed).png().toFile(markPath);

for (const size of [32, 16]) {
  await sharp(trimmed)
    .resize(size, size, { fit: 'contain' })
    .png()
    .toFile(path.join(projectRoot, 'public', 'favicon-' + size + '.png'));
}

const appleMark = await sharp(trimmed).resize(138, 138, { fit: 'contain' }).png().toBuffer();
await sharp({
  create: {
    width: 180,
    height: 180,
    channels: 4,
    background: '#0F1117',
  },
})
  .composite([{ input: appleMark, left: 21, top: 21 }])
  .png()
  .toFile(path.join(projectRoot, 'public', 'apple-touch-icon.png'));

const socialMark = await sharp(trimmed).resize(470, 470, { fit: 'contain' }).png().toBuffer();
await sharp({
  create: {
    width: 1200,
    height: 630,
    channels: 4,
    background: '#0F1117',
  },
})
  .composite([{ input: socialMark, left: 75, top: 80 }])
  .png()
  .toFile(path.join(projectRoot, 'public', 'og-image.png'));

console.log('Generated transparent logo mark, favicons, Apple touch icon, and Open Graph image.');
