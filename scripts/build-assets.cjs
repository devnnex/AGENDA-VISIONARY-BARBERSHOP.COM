/* Optional asset rebuild: npm install, then npm run build:assets. Existing photos stay local. */
const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");
const root = path.resolve(__dirname, ".."),
  images = path.join(root, "images");
const photos = {
  manicure: "photo-1610992015732-2449b76344bc",
  spa: "https://images.pexels.com/photos/19695950/pexels-photo-19695950.jpeg?auto=compress&cs=tinysrgb&w=800",
  pedicure:
    "https://images.pexels.com/photos/34930127/pexels-photo-34930127.jpeg?auto=compress&cs=tinysrgb&w=800",
  nails: "photo-1604654894610-df63bc536371",
  color: "photo-1562322140-8baeececf3df",
  hair: "photo-1562322140-8baeececf3df",
  treatment: "photo-1562322140-8baeececf3df",
  makeup: "photo-1522335789203-aabd1fc54bc9",
};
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
  const downloaded = new Map();
  for (const [name, id] of Object.entries(photos)) {
    let buffer = downloaded.get(id);
    if (!buffer) {
      const response = await fetch(
        id.startsWith("https://")
          ? id
          : `https://images.unsplash.com/${id}?auto=format&fit=crop&w=800&q=80`,
        { signal: AbortSignal.timeout(30000) },
      );
      if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
      buffer = Buffer.from(await response.arrayBuffer());
      downloaded.set(id, buffer);
    }
    await sharp(buffer)
      .resize(600, 420, { fit: "cover" })
      .webp({ quality: 78 })
      .toFile(path.join(images, `service-${name}.webp`));
    console.log("Ready: " + name);
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
