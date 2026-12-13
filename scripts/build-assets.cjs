/* Optional asset rebuild: npm install, then npm run build:assets. Existing photos stay local. */
const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");
const root = path.resolve(__dirname, ".."),
  images = path.join(root, "images");
async function main() {
  await sharp(path.join(images, "visionary-logo.png"))
    .resize({ width: 700, withoutEnlargement: true })
    .webp({ quality: 88 })
    .toFile(path.join(images, "visionary-logo.webp"));
  await sharp(path.join(images, "red-flames.png"))
    .resize({ width: 1600, withoutEnlargement: true })
    .webp({ quality: 77 })
    .toFile(path.join(images, "red-flames.webp"));
  await sharp(path.join(images, "Screenshot 2025-10-31 134118.png"))
    .resize({ width: 900, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toFile(path.join(images, "portada-barber.webp"));
  const svg = await fs.readFile(path.join(images, "icon.svg"));
  for (const size of [192, 512])
    await sharp(svg)
      .resize(size, size)
      .png()
      .toFile(path.join(images, `icon-${size}.png`));
  await sharp(svg)
    .resize(512, 512)
    .png()
    .toFile(path.join(images, "icon-maskable-512.png"));
  const badge = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><path fill="white" d="M12 12h18l18 52 18-52h18L57 84H39z"/></svg>',
  );
  await sharp(badge).png().toFile(path.join(images, "badge-96.png"));
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
