// Copia o site (pasta acima de desktop/) para desktop/web, que vai dentro do app.
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..", "..");
const out = path.resolve(__dirname, "..", "web");
const items = ["index.html", "manifest.webmanifest", "css", "js", "assets"];

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const it of items) {
  const from = path.join(root, it);
  if (!fs.existsSync(from)) { console.warn("Não encontrado:", it); continue; }
  fs.cpSync(from, path.join(out, it), { recursive: true });
}
console.log("Site copiado para", out);
