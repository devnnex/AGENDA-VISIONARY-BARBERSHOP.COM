const fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
for (const name of fs.readdirSync(root).filter((n) => n.endsWith(".js")))
  new vm.Script(fs.readFileSync(path.join(root, name), "utf8"), {
    filename: name,
  });
new vm.Script(fs.readFileSync(path.join(root, "backend/Code.gs"), "utf8"), {
  filename: "Code.gs",
});
const manifest = JSON.parse(
  fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8"),
);
for (const icon of manifest.icons)
  assert.ok(fs.existsSync(path.join(root, icon.src)), icon.src);
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
for (const file of [
  ...sw
    .match(/const SHELL\s*=\s*\[([\s\S]*?)\];/)[1]
    .matchAll(/["']\.\/([^"']*)["']/g),
]
  .map((m) => m[1])
  .filter(Boolean))
  assert.ok(fs.existsSync(path.join(root, file)), file);
const html = fs.readFileSync(path.join(root, "admin.html"), "utf8");
assert.ok(!html.includes("login-close"));
assert.ok(!html.includes("ADMIN_PASS"));
console.log("JS / Apps Script syntax, PWA assets and login checks passed.");
