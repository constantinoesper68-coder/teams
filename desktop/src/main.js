/* ==========================================================
   Papo Desktop (Electron)
   - Carrega o site empacotado em desktop/web pelo endereço papo://app/
     (ou um site publicado, se PAPO_URL / config.json "url" estiver definido)
   - Ícone na bandeja, fechar = minimizar para a bandeja
   - Notificações nativas, contador no ícone, piscar na barra de tarefas
   - Compartilhamento de tela com seletor de tela/janela
   - Busca de notícias e cotações sem bloqueio de CORS (lista de sites permitidos)
   ========================================================== */
const {
  app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, shell, session, protocol, net,
  Notification, desktopCapturer, screen
} = require("electron");
const path = require("path");
const fs = require("fs");
const { pathToFileURL } = require("url");

const APP_ID = "app.papo.desktop";
const SCHEME = "papo";
const WEB_DIR = path.join(__dirname, "..", "web");
const BUILD = path.join(__dirname, "..", "build");
const isMac = process.platform === "darwin";

protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
]);

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.setAppUserModelId(APP_ID);

let win = null, tray = null, quitting = false, unread = 0, activity = 0;

/* ---------- configurações salvas ---------- */
const cfgFile = () => path.join(app.getPath("userData"), "settings.json");
function readCfg() { try { return JSON.parse(fs.readFileSync(cfgFile(), "utf8")); } catch (e) { return {}; } }
function writeCfg(patch) { const c = { ...readCfg(), ...patch }; try { fs.writeFileSync(cfgFile(), JSON.stringify(c, null, 2)); } catch (e) { /* ignora */ } return c; }

// endereço do app: site publicado (opcional) ou arquivos empacotados
function startUrl() {
  if (process.env.PAPO_URL) return process.env.PAPO_URL;
  try {
    const c = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "config.json"), "utf8"));
    if (c.url) return c.url;
  } catch (e) { /* sem config.json */ }
  return `${SCHEME}://app/index.html`;
}
const APP_ORIGIN = () => new URL(startUrl()).origin;

/* ---------- janela ---------- */
function createWindow() {
  const saved = readCfg().bounds;
  const area = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: saved?.width || Math.min(1360, area.width), height: saved?.height || Math.min(860, area.height),
    x: saved?.x, y: saved?.y, minWidth: 380, minHeight: 520,
    title: "Papo", backgroundColor: "#14112a", show: false, autoHideMenuBar: true,
    icon: path.join(BUILD, "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true,
      backgroundThrottling: false     // chamadas e lembretes continuam com a janela escondida
    }
  });
  if (readCfg().maximized) win.maximize();
  win.once("ready-to-show", () => { if (!process.argv.includes("--hidden")) win.show(); });
  win.loadURL(startUrl());

  const saveBounds = () => { if (!win.isMaximized() && !win.isMinimized()) writeCfg({ bounds: win.getBounds() }); writeCfg({ maximized: win.isMaximized() }); };
  win.on("resize", saveBounds); win.on("move", saveBounds);

  // fechar a janela só esconde (o Papo continua recebendo mensagens e chamadas)
  win.on("close", e => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (!readCfg().trayTipShown && tray && process.platform === "win32") {
      tray.displayBalloon({ title: "O Papo continua aberto", content: "Ele fica aqui na bandeja para você receber mensagens e chamadas.", iconType: "info" });
      writeCfg({ trayTipShown: true });
    }
  });
  win.on("focus", () => win.flashFrame(false));

  // links externos abrem no navegador
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (new URL(url).origin !== APP_ORIGIN()) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); }
  });

  // menu do botão direito (copiar, colar, corretor)
  win.webContents.on("context-menu", (_e, p) => {
    const items = [];
    if (p.misspelledWord) {
      p.dictionarySuggestions.slice(0, 5).forEach(s => items.push({ label: s, click: () => win.webContents.replaceMisspelling(s) }));
      if (items.length) items.push({ type: "separator" });
    }
    if (p.linkURL && /^https?:/.test(p.linkURL)) items.push({ label: "Abrir link no navegador", click: () => shell.openExternal(p.linkURL) }, { type: "separator" });
    if (p.isEditable) items.push({ role: "cut", label: "Recortar" }, { role: "copy", label: "Copiar" }, { role: "paste", label: "Colar" }, { role: "selectAll", label: "Selecionar tudo" });
    else if (p.selectionText) items.push({ role: "copy", label: "Copiar" });
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
}

function showWindow() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}
const send = cmd => { showWindow(); win.webContents.send("papo:command", cmd); };

/* ---------- bandeja ---------- */
function trayIcon() {
  const img = nativeImage.createFromPath(path.join(BUILD, isMac ? "tray-16.png" : "tray.png"));
  return isMac ? img.resize({ width: 18, height: 18 }) : img;
}
function buildTrayMenu() {
  const login = app.getLoginItemSettings().openAtLogin;
  return Menu.buildFromTemplate([
    { label: "Abrir o Papo", click: showWindow },
    { type: "separator" },
    { label: "Busca rápida", accelerator: "CommandOrControl+K", click: () => send("search") },
    { label: "Atividade", click: () => send("activity") },
    { label: "Calendário", click: () => send("calendar") },
    { label: "Descobrir (notícias e cripto)", click: () => send("discover") },
    { type: "separator" },
    { label: "Iniciar com o computador", type: "checkbox", checked: login,
      click: m => { app.setLoginItemSettings({ openAtLogin: m.checked, args: ["--hidden"] }); tray.setContextMenu(buildTrayMenu()); } },
    { label: "Configurações", click: () => send("settings") },
    { type: "separator" },
    { label: "Sair do Papo", click: () => { quitting = true; app.quit(); } }
  ]);
}
function createTray() {
  tray = new Tray(trayIcon());
  tray.setToolTip("Papo");
  tray.setContextMenu(buildTrayMenu());
  tray.on("click", () => (win?.isVisible() && win.isFocused() && !isMac ? win.hide() : showWindow()));
}

function paintBadge() {
  const n = unread + activity;
  if (isMac || process.platform === "linux") app.setBadgeCount(n);
  if (process.platform === "win32" && win) {
    win.setOverlayIcon(n ? nativeImage.createFromPath(path.join(BUILD, "badge.png")) : null, n ? `${n} novidades` : "");
  }
  tray?.setToolTip(n ? `Papo · ${n} novidade${n > 1 ? "s" : ""}` : "Papo");
}

/* ---------- menu da aplicação ---------- */
function createAppMenu() {
  const template = [
    ...(isMac ? [{ label: "Papo", submenu: [{ role: "about", label: "Sobre o Papo" }, { type: "separator" }, { role: "hide", label: "Ocultar" }, { role: "unhide", label: "Mostrar tudo" }, { type: "separator" }, { label: "Sair", accelerator: "Cmd+Q", click: () => { quitting = true; app.quit(); } }] }] : []),
    { label: "Editar", submenu: [{ role: "undo", label: "Desfazer" }, { role: "redo", label: "Refazer" }, { type: "separator" }, { role: "cut", label: "Recortar" }, { role: "copy", label: "Copiar" }, { role: "paste", label: "Colar" }, { role: "selectAll", label: "Selecionar tudo" }] },
    { label: "Ir", submenu: [
      { label: "Busca rápida", accelerator: "CommandOrControl+K", click: () => send("search") },
      { label: "Calendário", accelerator: "CommandOrControl+Shift+C", click: () => send("calendar") },
      { label: "Descobrir", accelerator: "CommandOrControl+Shift+D", click: () => send("discover") },
      { label: "Atividade", accelerator: "CommandOrControl+Shift+A", click: () => send("activity") }
    ] },
    { label: "Exibir", submenu: [{ role: "reload", label: "Recarregar" }, { role: "togglefullscreen", label: "Tela cheia" }, { type: "separator" }, { role: "zoomIn", label: "Aumentar" }, { role: "zoomOut", label: "Diminuir" }, { role: "resetZoom", label: "Tamanho original" }, { type: "separator" }, { role: "toggleDevTools", label: "Ferramentas de desenvolvedor" }] },
    { label: "Janela", submenu: [{ role: "minimize", label: "Minimizar" }, { label: "Fechar janela", accelerator: "CommandOrControl+W", click: () => win?.hide() }] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ---------- compartilhamento de tela ---------- */
function pickSource(sources) {
  return new Promise(resolve => {
    const picker = new BrowserWindow({
      parent: win, modal: true, width: 760, height: 560, resizable: false, minimizable: false, maximizable: false,
      title: "Compartilhar tela", backgroundColor: "#1b1736", autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, "picker-preload.js"), contextIsolation: true, sandbox: true }
    });
    let done = false;
    const finish = id => { if (done) return; done = true; ipcMain.removeHandler("picker:sources"); ipcMain.removeAllListeners("picker:choose"); resolve(sources.find(s => s.id === id) || null); if (!picker.isDestroyed()) picker.close(); };
    ipcMain.handle("picker:sources", () => sources.map(s => ({ id: s.id, name: s.name, thumb: s.thumbnail.toDataURL(), screen: s.id.startsWith("screen") })));
    ipcMain.on("picker:choose", (_e, id) => finish(id));
    picker.on("closed", () => finish(null));
    picker.loadFile(path.join(__dirname, "picker.html"));
  });
}

/* ---------- busca de notícias/cotações sem CORS ---------- */
const ALLOWED_HOSTS = [
  "api.binance.com", "data-api.binance.vision", "www.binance.com", "api.bybit.com", "api.coingecko.com",
  "api.dexscreener.com", "api.geckoterminal.com", "api.llama.fi", "api.hyperliquid.xyz", "lite-api.jup.ag",
  "api-v3.raydium.io", "hn.algolia.com", "api.alternative.me", "api.mymemory.translated.net", "mempool.space", "fapi.binance.com", "stablecoins.llama.fi", "dev.to", "api.rss2json.com",
  "www.coindesk.com", "cointelegraph.com", "portaldobitcoin.uol.com.br", "livecoins.com.br",
  "tecnoblog.net", "canaltech.com.br", "www.theverge.com", "techcrunch.com", "github.blog", "www.smashingmagazine.com"
];
async function fetchText(_e, url, body) {
  const u = new URL(url);
  if (u.protocol !== "https:" || !ALLOWED_HOSTS.includes(u.hostname)) throw new Error("Endereço não permitido: " + u.hostname);
  const r = await net.fetch(url, body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: String(body).slice(0, 10000) }
    : { headers: { "User-Agent": "Mozilla/5.0 PapoDesktop", Accept: "application/json, application/rss+xml, application/xml, text/xml, */*" } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const text = await r.text();
  return text.length > 5e6 ? text.slice(0, 5e6) : text;
}

/* ---------- início ---------- */
app.whenReady().then(() => {
  // arquivos do site empacotado
  protocol.handle(SCHEME, req => {
    const { pathname } = new URL(req.url);
    const file = path.normalize(path.join(WEB_DIR, decodeURIComponent(pathname)));
    if (!file.startsWith(WEB_DIR)) return new Response("Não encontrado", { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });

  const ses = session.defaultSession;
  const trusted = wc => { try { return new URL(wc.getURL()).origin === APP_ORIGIN(); } catch (e) { return false; } };
  const ALLOW = new Set(["media", "notifications", "display-capture", "clipboard-sanitized-write", "fullscreen", "mediaKeySystem"]);
  ses.setPermissionRequestHandler((wc, perm, cb) => cb(ALLOW.has(perm) && trusted(wc)));
  ses.setPermissionCheckHandler((wc, perm) => ALLOW.has(perm) && (!wc || trusted(wc)));
  if (!isMac) ses.setSpellCheckerLanguages(["pt-BR", "en-US"].filter(l => ses.availableSpellCheckerLanguages.includes(l)));

  ses.setDisplayMediaRequestHandler(async (_req, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ["screen", "window"], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: false });
      const own = win?.getMediaSourceId();
      const chosen = await pickSource(sources.filter(s => s.id !== own));
      if (!chosen) return callback({});
      callback({ video: chosen, ...(process.platform === "win32" ? { audio: "loopback" } : {}) });
    } catch (e) { console.error(e); callback({}); }
  }, { useSystemPicker: true });   // no macOS 15+ usa o seletor do próprio sistema

  ipcMain.on("papo:badge", (_e, n) => { unread = Math.max(0, n | 0); paintBadge(); });
  ipcMain.on("papo:activity", (_e, n) => { activity = Math.max(0, n | 0); paintBadge(); });
  ipcMain.on("papo:notify", (_e, title, body) => {
    if (!Notification.isSupported()) return;
    const n = new Notification({ title: String(title).slice(0, 120), body: String(body || "").slice(0, 300), icon: path.join(BUILD, "icon.png"), silent: true });
    n.on("click", showWindow);
    n.show();
    if (win && !win.isFocused()) win.flashFrame(true);
  });
  ipcMain.handle("papo:fetchText", fetchText);

  createAppMenu();
  createWindow();
  createTray();
});

app.on("second-instance", showWindow);
app.on("activate", showWindow);
app.on("before-quit", () => { quitting = true; });
app.on("window-all-closed", () => { if (!isMac) app.quit(); });
